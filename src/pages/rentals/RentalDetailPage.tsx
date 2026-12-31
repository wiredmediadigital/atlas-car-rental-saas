import {
  ArrowLeft,
  CalendarClock,
  Check,
  Gauge,
  MoreHorizontal,
  Repeat,
  Trash2,
  UserRound,
  XCircle,
  type LucideIcon,
} from 'lucide-react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { customerDetailPath, paths, vehicleDetailPath } from '@/app/routes/paths'
import { ErrorState } from '@/components/feedback/ErrorState'
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Field,
  Input,
  PageHeader,
  Skeleton,
  useToast,
} from '@/components/ui'
import { RentalCostPanel } from '@/features/expenses/components/RentalCostPanel'
import { AddChargeForm } from '@/features/rentals/components/AddChargeForm'
import { OptionalProductPicker } from '@/features/rentals/components/OptionalProductPicker'
import { RentalLifecycleProgress } from '@/features/rentals/components/RentalLifecycleProgress'
import { OptionalProductTimeline } from '@/features/rentals/components/OptionalProductTimeline'
import { fetchOptionalProductTimeline, previewOptionalProduct } from '@/features/rentals/api'
import type { OptionalProductLifecycleFact } from '@/features/rentals/optional-product-period'
import {
  PROTECTION_DECISION_LABELS,
  protectionPackagesFor,
  type ProtectionPricing,
  readAgreedProtection,
} from '@/features/rentals/protection-decision'
import { AmendmentHistory } from '@/features/rentals/components/AmendmentHistory'
import { ChargesPanel } from '@/features/rentals/components/ChargesPanel'
import { ConditionPhotos } from '@/features/rentals/components/ConditionPhotos'
import { InvoicePanel } from '@/features/invoices/components/InvoicePanel'
import { RentalMessageLog } from '@/features/communications/components/RentalMessageLog'
import { RentalExceptions } from '@/features/rentals/components/RentalExceptions'
import { ContractPanel } from '@/features/rentals/components/ContractPanel'
import { ExtendDialog } from '@/features/rentals/components/ExtendDialog'
import { HandoverDialog } from '@/features/rentals/components/HandoverDialog'
import { PaymentDialog } from '@/features/rentals/components/PaymentDialog'
import { PaymentsPanel } from '@/features/rentals/components/PaymentsPanel'
import {
  DepositActionDialog,
  type DepositActionIntent,
} from '@/features/rentals/components/DepositActionDialog'
import { DepositPanel } from '@/features/rentals/components/DepositPanel'
import { DepositRequirementDialog } from '@/features/rentals/components/DepositRequirementDialog'
import { SettleReleaseDialog } from '@/features/rentals/components/SettleReleaseDialog'
import { useTeamMembers } from '@/features/team/queries'
import { RentalEligibilityPanel } from '@/features/customers/components/RentalEligibilityPanel'
import { energyIcon, energyLabel } from '@/features/vehicles/energy'
import { useVehicle, useVehicleReadings } from '@/features/vehicles/queries'
import { FinancialOverview } from '@/features/rentals/components/FinancialOverview'
import { DistanceSummary } from '@/features/rentals/components/DistanceSummary'
import { distancePosition } from '@/features/rentals/distance-pricing'
import { QuoteTotals } from '@/features/rentals/components/QuoteSummary'
import {
  OverdueBadge,
  PaymentStatusBadge,
  RentalStatusBadge,
} from '@/features/rentals/components/RentalBadges'
import { RentalTabs, isRentalTab, type RentalTab } from '@/features/rentals/components/RentalTabs'
import { DamageAssessments } from '@/features/rentals/components/DamageAssessments'
import { ReturnChargeReview } from '@/features/rentals/components/ReturnChargeReview'
import { completionBlockedReason, summariseChargeReview } from '@/features/rentals/charge-review'
import { useRentalIncidents } from '@/features/incidents/queries'
import { SubstituteVehicleDialog } from '@/features/rentals/components/SubstituteVehicleDialog'
import {
  ACTION_LABELS,
  describeRentalState,
  actionState,
  nextStep,
  type RentalAction,
} from '@/features/rentals/lifecycle'
import { baseChargeMismatch, parseKeptAmount, quoteFromRows } from '@/features/rentals/pricing'
import {
  CANCELLATION_FEE_DIALOG_DESCRIPTION,
  cancellationFeeSummary,
  feeAdjustmentLabel,
  noShowFeeSummary,
} from '@/features/rentals/exception-copy'
import { formatMoney, minorToDecimalString } from '@/lib/money/money'
import {
  useAddCharge,
  useCancelRental,
  useMoveToAccount,
  useChargeReview,
  useDamageAssessments,
  useCompleteRental,
  useConfirmProposedCharge,
  useProposeDamageCharge,
  useWaiveProposedCharge,
  useConfirmRental,
  useDeleteRental,
  useCancelDepositRelease,
  useDepositPosition,
  useDepositReleases,
  useDepositRequirementHistory,
  useRemoveCharge,
  useRental,
  useReverseCharge,
  useRepriceRental,
  useRentalBoardEntry,
  useRentalDrivers,
  useRentalLineItems,
  useRentalUsage,
  useRentalContracts,
  useSetCancellationFee,
  useOptionalProducts,
} from '@/features/rentals/queries'
import { useDistanceUnit } from '@/features/workspace/useOrganizationSettings'
import { useOrganization, usePermission, useRole } from '@/features/workspace/workspace-context'
import { collectionPlace, returnPlace } from '@/features/rentals/places'
import { formatDateTime } from '@/lib/datetime/format'
import { toErrorMessage } from '@/lib/supabase/errors'
import { EMPTY_DEPOSIT_POSITION, checkoutDepositReadiness } from '@/features/rentals/deposits'
import { TaxSelectionControl } from '@/features/taxes/components/TaxSelectionControl'
import { useRentalTaxDocumentFacts } from '@/features/taxes/queries'

/**
 * Has the vehicle actually gone out?
 *
 * This used to also return true once the scheduled collection time passed,
 * which is not the same question. A rental whose collection slot came and went
 * while the car sat on the forecourt has not commenced, and treating it as
 * though it had locked staff out of ordinary product and insurance changes
 * they are entitled to make. `status` moves to `active` in the same statement
 * that records the handover, so it is the fact to read; `picked_up_at` is not,
 * because historical backfill can leave it null on genuinely active rentals.
 *
 * `completed` counts too, and has to. The question is whether the vehicle ever
 * went out, not whether it is out right now, and a completed rental is one
 * that was collected and brought back. Leaving it out would let the interface
 * offer removals that `app.guard_optional_product_reversal` refuses.
 */
function useRentalCommencement(status: string | undefined) {
  return status === 'active' || status === 'completed'
}

/**
 * One rental contract, and everything the desk does to it.
 *
 * The actions offered are the ones the lifecycle actually allows in the current
 * state; the rest are shown disabled with the reason, rather than hidden. A
 * button that vanishes teaches nobody anything, and "why can't I complete
 * this?" is the question the desk actually has.
 */
export function RentalDetailPage() {
  const { rentalId } = useParams<{ rentalId: string }>()
  const taxFactsQuery = useRentalTaxDocumentFacts(rentalId)
  const organization = useOrganization()
  const role = useRole()
  const distanceUnit = useDistanceUnit()
  const navigate = useNavigate()
  const toast = useToast()

  const canUpdate = usePermission('rentals.update')
  const canDelete = usePermission('rentals.delete')
  const canRecordPayment = usePermission('payments.create')
  const canVoidPayment = usePermission('payments.delete')
  const canManagePhotos = usePermission('rentals.update')
  const canRemovePhotos = usePermission('rentals.delete')
  const canViewExpenses = usePermission('expenses.view')
  const canReverseCharge = usePermission('rentals.reverse_charge')
  const canDecideProposedCharge = usePermission('rentals.decide_proposed_charge')
  const canAssessDamage = usePermission('rentals.assess_damage')
  const canIssueInvoice = usePermission('invoices.issue')
  const canCorrectInvoice = usePermission('invoices.void')
  /*
   * Applying, authorizing and refunding deposit money all ask for manager in
   * the database. Reversing a charge is the existing manager-level permission
   * on this screen, so it is reused rather than inventing a new one -- a
   * second permission meaning the same thing is how the two drift apart.
   */
  const canManageDeposits = canReverseCharge
  const canRecordExpense = usePermission('expenses.create')

  const rentalQuery = useRental(rentalId)
  const optionalProductsQuery = useOptionalProducts()
  /*
   * The deposit figures, read from the database rather than derived here. The
   * dialog's old `agreed - held` suggestion asked the desk to re-collect a
   * deposit it had deliberately applied or returned.
   */
  const depositQuery = useDepositPosition(rentalId)
  const depositReleasesQuery = useDepositReleases(rentalId)
  // W2-F01. The record of what was required, beside the record of what moved.
  const depositRequirementHistoryQuery = useDepositRequirementHistory(rentalId)
  const depositPosition = depositQuery.data ?? EMPTY_DEPOSIT_POSITION
  /*
   * Authorizations awaiting payment. Scenario 6 found "Record refund" opening
   * the ordinary refund dialog, which knew nothing about these: it wrote an
   * unlinked payment, drained the held balance and left the authorization
   * open, so the deposit reported as settled while the authorization read
   * "awaiting payment". When one of these exists, paying it IS the refund.
   */
  const payableReleases = useMemo(
    () =>
      (depositReleasesQuery.data ?? []).filter(
        (release) =>
          release.settled_at === null &&
          release.cancelled_at === null &&
          /*
           * Payable, not merely open. An authorization standing against a
           * deposit that no longer holds the money cannot be paid, and
           * offering to pay it opens a dialog whose only possible outcome is a
           * refusal. That is the state RNT-2026-00008 was left in.
           */
          /*
           * Outstanding, not approved. RC-UAT-008 let an authorization be
           * drawn in parts, so a $500 approval with $200 already returned is
           * payable while $300 is held, not only while $500 is.
           */
          Number(release.amount_minor) - Number(release.settled_minor) <=
            depositPosition.held_minor,
      ),
    [depositReleasesQuery.data, depositPosition.held_minor],
  )

  /*
   * Names for the ids on the authorization history. Fetched only when there is
   * a history to put names on; the directory is readable by every member and
   * the cache is shared with the Team screen.
   */
  /*
   * Names for the actor ids on the deposit, requirement and eligibility
   * records. Management sees all three, so the directory is fetched for them
   * whatever this rental happens to carry; the cache is shared with the Team
   * screen, so it costs one request per session rather than one per rental.
   */
  const teamQuery = useTeamMembers(
    role === 'owner' ||
      role === 'admin' ||
      role === 'manager' ||
      (depositReleasesQuery.data ?? []).length > 0 ||
      (depositRequirementHistoryQuery.data ?? []).length > 0,
  )
  const actorNames = useMemo(
    () => new Map((teamQuery.data ?? []).map((member) => [member.user_id, member.display_name])),
    [teamQuery.data],
  )
  const [depositAction, setDepositAction] = useState<DepositActionIntent | null>(null)
  const [isChangingDepositRequirement, setIsChangingDepositRequirement] = useState(false)
  const [isSettlingRelease, setIsSettlingRelease] = useState(false)
  const cancelDepositRelease = useCancelDepositRelease()
  const boardQuery = useRentalBoardEntry(rentalId)
  const contractsQuery = useRentalContracts(rentalId)
  const linesQuery = useRentalLineItems(rentalId)
  const optionalProductTimelineQuery = useQuery({
    queryKey: ['organization', organization.id, 'rentals', rentalId, 'optional-product-timeline'],
    queryFn: async () =>
      (await fetchOptionalProductTimeline(rentalId!)) as unknown as OptionalProductLifecycleFact[],
    enabled: Boolean(rentalId),
  })
  const reprice = useRepriceRental(rentalId)
  const driversQuery = useRentalDrivers(rentalId)
  const usageQuery = useRentalUsage(rentalId)
  const lifecycleFactsState = [boardQuery, contractsQuery, driversQuery, depositQuery].some(
    (query) => query.isError,
  )
    ? 'error'
    : [boardQuery, contractsQuery, driversQuery, depositQuery].some(
          (query) => query.data === undefined,
        )
      ? 'loading'
      : 'ready'
  const retryLifecycleFacts = () => {
    void Promise.all([
      boardQuery.refetch(),
      contractsQuery.refetch(),
      driversQuery.refetch(),
      depositQuery.refetch(),
    ])
  }

  const chargeReviewQuery = useChargeReview(rentalId)
  const confirmProposedCharge = useConfirmProposedCharge()
  const waiveProposedCharge = useWaiveProposedCharge()
  const proposeDamageCharge = useProposeDamageCharge(rentalId ?? '')
  const rentalIncidentsQuery = useRentalIncidents(rentalId)
  /*
   * RC-UAT-001. The reader that was missing. An assessment covered in full by
   * the agreed protection raises no proposal, so it appears in no charge
   * review and nothing else on this page would ever have asked for it.
   */
  const damageAssessmentsQuery = useDamageAssessments(rentalId)

  const confirmRental = useConfirmRental(rentalId ?? '')
  const completeRental = useCompleteRental(rentalId ?? '')
  const cancelRental = useCancelRental(rentalId ?? '')
  const setCancellationFee = useSetCancellationFee(rentalId ?? '')
  const moveToAccount = useMoveToAccount(rentalId ?? '')
  const addCharge = useAddCharge(rentalId ?? '')
  const removeCharge = useRemoveCharge()
  const reverseCharge = useReverseCharge()
  const deleteRental = useDeleteRental()

  /*
   * The tab lives in the address bar, not in component state. Somebody looking
   * at a disputed charge sends a colleague the link, and a link that always
   * lands on Overview makes them hunt for what they were shown.
   */
  const [params, setParams] = useSearchParams()
  const tabParam = params.get('tab')
  const tab: RentalTab = isRentalTab(tabParam) ? tabParam : 'overview'

  const [handover, setHandover] = useState<'pickup' | 'return' | null>(null)
  const [payment, setPayment] = useState<'charge' | 'deposit' | 'refund-deposit' | 'refund' | null>(
    null,
  )
  const [isExtending, setIsExtending] = useState(false)
  const [isSubstituting, setIsSubstituting] = useState(false)
  const [isCancelling, setIsCancelling] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [cancelFee, setCancelFee] = useState('')
  const [cancelTaxIds, setCancelTaxIds] = useState<readonly string[] | null>(null)
  const [isSettingFee, setIsSettingFee] = useState(false)
  const [feeDraft, setFeeDraft] = useState('')
  const [feeTaxIds, setFeeTaxIds] = useState<readonly string[] | null>(null)
  const [isKeeping, setIsKeeping] = useState(false)
  const [keepDraft, setKeepDraft] = useState('')

  const rental = rentalQuery.data

  /*
   * What the desk can offer the customer at hand-over, and what the server says
   * each package costs on this rental.
   *
   * Read here rather than inside the dialog so the hand-over does not wait on a
   * request of its own at the one moment somebody is standing at the counter --
   * and read ABOVE the early returns below, because `useQueries` is a hook and
   * a hook behind a conditional return is a different hook order on the render
   * after the rental arrives.
   *
   * The browser must not work the charge out for itself.
   * `rental_add_optional_product` derives the service period, and the rental's
   * recorded `billable_days` is supplied when it is created and need not equal
   * that -- so daily rate times that figure can quote a customer a sum nobody
   * will charge them. `rental_optional_product_preview` is the same calculation
   * the posting path makes, which is the only reason it can be read aloud.
   */
  const protectionCatalogueState = optionalProductsQuery.isError
    ? 'error'
    : optionalProductsQuery.data === undefined
      ? 'loading'
      : 'ready'
  const offeredProtection = protectionPackagesFor(
    optionalProductsQuery.data ?? [],
    rental?.currency ?? '',
  )
  const protectionPricingQueries = useQueries({
    queries: offeredProtection.map((option) => ({
      queryKey: [
        'organization',
        organization.id,
        'rentals',
        rentalId,
        'optional-preview',
        option.id,
        1,
      ],
      queryFn: () => previewOptionalProduct(rentalId ?? '', option.id, 1),
      enabled: Boolean(rentalId),
      retry: false,
    })),
  })
  const protectionPricing = new Map<string, ProtectionPricing>()
  offeredProtection.forEach((option, index) => {
    const quoted = protectionPricingQueries[index]?.data
    if (quoted) {
      protectionPricing.set(option.id, {
        chargeMinor: quoted.gross_minor,
        taxMinor: quoted.tax_minor,
        billableDays: quoted.billable_days,
      })
    }
  })
  /*
   * The hired vehicle, for one word on this screen: whether its handover
   * percentages are fuel or battery. The rental read model does not carry a
   * fuel type and is not being changed to, so the fleet row is read instead --
   * the same cached row the fleet screen and the vehicle page already hold.
   * Absent or still loading reads "Fuel", which is what this screen said
   * before.
   */
  const vehicleQuery = useVehicle(rental?.vehicle_id)
  const energy = energyLabel(vehicleQuery.data?.fuel_type)
  const EnergyIcon = energyIcon(vehicleQuery.data?.fuel_type)
  /*
   * The last readings recorded against the hired vehicle, so the handover and
   * return dialogs can show the desk what it is starting from. Reference only:
   * see `features/vehicles/readings.ts`. Keyed by vehicle, so a substitution or
   * a swap re-reads rather than carrying the previous car's numbers across.
   */
  const readingsQuery = useVehicleReadings(rental?.vehicle_id)
  const rentalCommenced = useRentalCommencement(rental?.status)
  const board = boardQuery.data
  const hasLiveContract = (contractsQuery.data ?? []).some(
    (contract) => contract.status === 'issued' || contract.status === 'signed',
  )
  const lines = useMemo(() => linesQuery.data ?? [], [linesQuery.data])

  /*
   * Charges a deposit could settle: a real charge, not a discount, not a
   * reversal, and not one already reversed by a counter-line. The database
   * refuses the rest anyway; this keeps them out of the picker.
   */
  const depositEligibleCharges = useMemo(() => {
    const reversed = new Set(
      lines.map((line) => line.reverses_line_item_id).filter((id): id is string => Boolean(id)),
    )
    return lines.filter(
      (line) =>
        !line.reverses_line_item_id && Number(line.amount_minor) > 0 && !reversed.has(line.id),
    )
  }, [lines])
  const drivers = driversQuery.data ?? []

  /*
   * The return review.
   *
   * Shown once the vehicle is back, and kept afterwards: a completed rental
   * still has to answer "what was I charged for the fuel, and who decided
   * that?". It is hidden before the return only because there is nothing to
   * show -- the proposals are computed at the return and the distance engine
   * posts at the same moment.
   */
  const chargeReviewRows = useMemo(() => chargeReviewQuery.data ?? [], [chargeReviewQuery.data])
  const rentalIsOpen = rental
    ? rental.status !== 'completed' && rental.status !== 'cancelled'
    : false
  const showChargeReview = Boolean(rental?.returned_at) || chargeReviewRows.length > 0
  /*
   * Whether THIS rental was agreed under a structured damage policy. Read from
   * the rental's own snapshot rather than from today's settings: an agency
   * that configured one yesterday has not thereby changed what last month's
   * customer agreed to, and `rental_propose_damage_charge` reads the same
   * place and refuses on the same ground.
   */
  const damagePolicyAgreed =
    ((rental?.rental_policy_terms as { damage?: { method?: string } } | null)?.damage?.method ??
      'not_configured') === 'assessed'

  const completionBlocked = completionBlockedReason(summariseChargeReview(chargeReviewRows))

  const locale = organization.locale
  const timeZone = organization.time_zone
  const when = (iso: string) => formatDateTime(new Date(iso), { locale, timeZone })
  const currency = rental?.currency ?? organization.default_currency
  const money = (amountMinor: number) => formatMoney(amountMinor, currency, { locale })

  /*
   * The comparison public.rental_reschedule assumes somebody is shown. Both
   * inputs are maintained -- rescheduling keeps the day count honest, and
   * substituting a vehicle keeps the day rate honest -- so a difference here
   * means the charge line is the thing that lagged.
   */
  const mismatch = useMemo(
    () => (rental ? baseChargeMismatch(rental, lines) : null),
    [rental, lines],
  )
  const canReprice = canUpdate

  /*
   * What the agency kept when this booking was called off, read from the
   * contract rather than from a column of its own: a cancellation fee is a
   * charge, and charges are lines.
   *
   * A cancelled booking with no such line has not been settled at all -- it was
   * cancelled before any of this existed and is still carrying the hire that
   * did not happen. That is worth saying out loud, because until somebody
   * settles it the customer's account reports the whole payment as refundable.
   */
  const feeLines = useMemo(() => lines.filter((line) => line.kind === 'cancellation_fee'), [lines])
  const cancellationFeeMinor = feeLines.reduce((total, line) => total + line.amount_minor, 0)
  const isSettled = feeLines.length > 0
  const exceptionKind = rental?.no_show_at ? 'no_show' : 'cancellation'
  const exceptionSummary = (feeMinor: number) =>
    exceptionKind === 'no_show'
      ? noShowFeeSummary(
          feeMinor,
          rental?.amount_paid_minor ?? 0,
          currency,
          rental?.balance_due_minor,
        )
      : cancellationFeeSummary(
          feeMinor,
          rental?.amount_paid_minor ?? 0,
          currency,
          rental?.balance_due_minor,
        )

  // Rental and tax facts refresh independently after a charge changes.
  const recordedTaxes =
    taxFactsQuery.data?.total_tax_minor === rental?.tax_minor ? taxFactsQuery.data : undefined
  const quote = useMemo(
    () =>
      quoteFromRows(
        lines,
        rental?.currency ?? organization.default_currency,
        rental?.tax_rate_bps ?? 0,
        recordedTaxes ?? { total_tax_minor: rental?.tax_minor ?? 0 },
      ),
    [
      lines,
      rental?.currency,
      rental?.tax_rate_bps,
      rental?.tax_minor,
      organization.default_currency,
      recordedTaxes,
    ],
  )

  if (rentalQuery.isError) {
    return (
      <Card>
        <ErrorState error={rentalQuery.error} onRetry={() => void rentalQuery.refetch()} />
      </Card>
    )
  }

  if (!rental || !rentalId) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Card>
          <CardBody className="space-y-3">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </CardBody>
        </Card>
      </div>
    )
  }

  /*
   * Past the point where a charge may be deleted outright.
   *
   * app.rental_is_finalized asks three questions: is the rental past draft, has
   * a contract been issued, and has anything been paid that was not voided. A
   * draft cannot be contracted, so the first and the last are the two this
   * screen can see. Getting this wrong is only ever a presentation error — the
   * trigger is what actually refuses the delete — but offering a button that
   * always fails is its own kind of lie.
   */
  const isFinalized =
    rental.status !== 'draft' || rental.amount_paid_minor !== 0 || rental.deposit_held_minor !== 0

  /*
   * W2-I. The same comparison app.require_deposit_before_rental_checkout makes,
   * so the desk learns the deposit is short before the customer is standing
   * there — not from the refusal. The gate is only applied once the position
   * has actually been read; while it is loading the screen knows nothing and
   * refuses nothing, and the database refuses a stale browser either way.
   */
  const checkoutDeposit = checkoutDepositReadiness(depositPosition)
  const depositBlocksCheckout =
    depositQuery.isSuccess && rental.status === 'reserved' && !checkoutDeposit.isSatisfied

  const protectionPackages = protectionPackagesFor(
    optionalProductsQuery.data ?? [],
    rental.currency,
    protectionPricing,
  )
  /*
   * The terms frozen when the decision was recorded. Read, never recomputed:
   * these are what the customer was told, at the price they were told it at,
   * and a later catalogue edit must not rewrite history on this screen.
   */
  const protectionTerms = (rental.protection_terms ?? null) as {
    product_name?: string
    customer_excess_minor?: number | null
  } | null
  /*
   * What checkout reads. The same snapshot as `protectionTerms` above, parsed
   * whole: the package, what kind of cover it is, the rate that was agreed,
   * the days it covers, the charge, its taxes and the excess. All of it from
   * the rental rather than the catalogue, so a package the agency has since
   * repriced still reads back as this customer agreed it.
   */
  const agreedProtection = readAgreedProtection(rental)

  const snapshot = {
    status: rental.status,
    hasPrimaryDriver: drivers.some((driver) => driver.driver_role === 'primary'),
    returnedAt: rental.returned_at,
    depositHeldMinor: rental.deposit_held_minor,
    balanceDueMinor: rental.balance_due_minor,
    depositCheckoutShortfallMinor: depositQuery.isSuccess
      ? checkoutDeposit.shortfallMinor
      : undefined,
  }

  const state = (action: RentalAction) => actionState(action, snapshot)
  const next = nextStep(snapshot)
  const nextState = next ? state(next) : null

  const runPrimary = async () => {
    try {
      if (next === 'confirm') {
        await confirmRental.mutateAsync()
        toast.success('Reservation confirmed', 'The vehicle is now held for these dates.')
      } else if (next === 'check-out') {
        setHandover('pickup')
      } else if (next === 'check-in') {
        setHandover('return')
      } else if (next === 'complete') {
        /*
         * The database refuses this while a proposal is undecided, because a
         * completed rental takes no further charges and the proposal would
         * simply be lost. Saying so here, with the review already on screen,
         * is better than letting the refusal arrive as an error -- the desk
         * finds out what to do rather than that something went wrong.
         */
        if (completionBlocked) {
          toast.error('Finish the charge review first', completionBlocked)
          document.getElementById('return-charges')?.scrollIntoView({ block: 'start' })
          return
        }
        await completeRental.mutateAsync()
        toast.success('Rental completed', 'The vehicle is back in the fleet.')
      }
    } catch (error) {
      toast.error('Could not do that', toErrorMessage(error))
    }
  }

  const confirmCancel = async () => {
    const feeMinor = parseKeptAmount(cancelFee, currency)
    if (feeMinor && cancelTaxIds === null) {
      toast.error('Wait for taxes to load')
      return
    }
    if (feeMinor === null) {
      toast.error('Could not cancel this', 'Enter the amount you are keeping, or leave it empty.')
      return
    }

    try {
      await cancelRental.mutateAsync({
        reason: cancelReason.trim() || null,
        feeMinor,
        taxIds: cancelTaxIds ?? [],
      })
      toast.success(
        'Reservation cancelled',
        feeMinor > 0
          ? cancellationFeeSummary(feeMinor, rental.amount_paid_minor, currency)
          : cancellationFeeSummary(0, rental.amount_paid_minor, currency),
      )
      setIsCancelling(false)
      setCancelReason('')
      setCancelFee('')
      setCancelTaxIds(null)
    } catch (error) {
      toast.error('Could not cancel this', toErrorMessage(error))
    }
  }

  const confirmKeep = async () => {
    const minor = parseKeptAmount(keepDraft, currency)
    if (minor === null || minor <= 0) {
      toast.error('Could not do that', 'Enter the amount to keep on the account.')
      return
    }

    try {
      await moveToAccount.mutateAsync({ amountMinor: minor, idempotencyKey: crypto.randomUUID() })
      toast.success(
        `${money(minor)} kept on account`,
        'It is off this booking and against this customer, ready for their next hire.',
      )
      setIsKeeping(false)
    } catch (failure) {
      toast.error('Could not do that', toErrorMessage(failure))
    }
  }

  const confirmFee = async () => {
    const feeMinor = parseKeptAmount(feeDraft, currency)
    if (feeMinor && feeTaxIds === null) {
      toast.error('Wait for taxes to load')
      return
    }
    if (feeMinor === null) {
      toast.error('Could not save that', 'Enter the amount you are keeping, or leave it empty.')
      return
    }

    try {
      await setCancellationFee.mutateAsync({ feeMinor, taxIds: feeTaxIds ?? [] })
      toast.success(
        feeMinor > 0 ? `Keeping ${money(feeMinor)}` : 'Nothing kept',
        'The customer’s account has been updated.',
      )
      setIsSettingFee(false)
    } catch (error) {
      toast.error('Could not save that', toErrorMessage(error))
    }
  }

  const confirmDelete = async () => {
    try {
      await deleteRental.mutateAsync(rentalId)
      toast.success('Draft removed', 'Nothing was attached to it.')
      void navigate(paths.rentals)
    } catch (error) {
      toast.error('Could not remove this draft', toErrorMessage(error))
    }
  }

  const vehicleLabel = board
    ? `${board.vehicle_make} ${board.vehicle_model} · ${board.vehicle_plate}`
    : 'this vehicle'

  const menuActions: RentalAction[] = ['extend', 'substitute-vehicle', 'cancel']

  return (
    <div className="space-y-6">
      <div>
        <Link
          to={paths.rentals}
          className="text-ink-subtle hover:text-ink inline-flex items-center gap-1.5 text-[0.8125rem] transition-colors"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          All rentals
        </Link>
      </div>

      <PageHeader
        title={rental.reference}
        eyebrow="Rental contract"
        description={describeRentalState(rental.status, rental.returned_at)}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {/*
              UAT. The step is shown even when it is blocked, disabled and with
              the reason in the alert below, rather than disappearing. A desk
              that has just taken a car back and sees no "Complete rental"
              anywhere has no way to find out that a held deposit is what is
              stopping it.
            */}
            {canUpdate && next ? (
              <Button
                variant="primary"
                leadingIcon={<Check />}
                onClick={() => void runPrimary()}
                disabled={!nextState?.available}
                isLoading={confirmRental.isPending || completeRental.isPending}
              >
                {ACTION_LABELS[next]}
              </Button>
            ) : null}

            {canUpdate ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="secondary" aria-label="More actions">
                    <MoreHorizontal className="size-4" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {menuActions.map((action) => {
                    const status = state(action)
                    return (
                      <DropdownMenuItem
                        key={action}
                        disabled={!status.available}
                        onSelect={() => {
                          if (action === 'extend') setIsExtending(true)
                          if (action === 'substitute-vehicle') setIsSubstituting(true)
                          if (action === 'cancel') setIsCancelling(true)
                        }}
                      >
                        {action === 'extend' ? <CalendarClock className="size-4" /> : null}
                        {action === 'substitute-vehicle' ? <Repeat className="size-4" /> : null}
                        {action === 'cancel' ? <XCircle className="size-4" /> : null}
                        {ACTION_LABELS[action]}
                      </DropdownMenuItem>
                    )
                  })}

                  {canDelete && usageQuery.data?.can_delete ? (
                    <DropdownMenuItem onSelect={() => setIsDeleting(true)}>
                      <Trash2 className="size-4" />
                      Delete draft
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <RentalStatusBadge status={rental.status} returnedAt={rental.returned_at} />
        <PaymentStatusBadge status={rental.payment_status} />
        <OverdueBadge isOverdue={board?.is_overdue ?? false} />
        {rental.status === 'active' && rental.returned_at ? (
          <span className="text-positive-700 inline-flex items-center gap-1.5 text-xs">
            <Check aria-hidden="true" className="size-4" />
            Vehicle returned · rental completion pending
          </span>
        ) : null}
        {rental.extension_count > 0 ? (
          <span className="text-ink-subtle text-[0.75rem]">
            Extended {rental.extension_count} {rental.extension_count === 1 ? 'time' : 'times'}
          </span>
        ) : null}
      </div>

      {/*
        W2-F07 and W2-F08. No longer gated on `draft`: confirming a reservation
        used to make the approval, the approver and the reason disappear, and a
        confirmed rental for a customer who has since been restricted said
        nothing at all. The panel decides what is worth saying for the state the
        rental is actually in.
      */}
      <RentalEligibilityPanel
        rentalId={rental.id}
        rentalStatus={rental.status}
        candidates={[
          {
            id: rental.customer_id,
            name:
              drivers.find((driver) => driver.customer_id === rental.customer_id)?.customer
                ?.display_name ?? 'Primary renter',
          },
          ...drivers
            .filter((driver) => driver.customer_id !== rental.customer_id)
            .map((driver) => ({
              id: driver.customer_id,
              name: driver.customer?.display_name ?? 'Additional driver',
            })),
        ]}
        canApprove={role === 'owner' || role === 'admin' || role === 'manager'}
        actorNames={actorNames}
        locale={locale}
        timeZone={timeZone}
      />

      <FinancialOverview
        rentalId={rentalId}
        currency={currency}
        locale={locale}
        totalMinor={rental.total_minor}
        customerObligationCreditMinor={rental.customer_obligation_credit_minor}
        amountPaidMinor={rental.amount_paid_minor}
        balanceDueMinor={rental.balance_due_minor}
        depositHeldMinor={rental.deposit_held_minor}
        depositAppliedMinor={depositPosition.applied_minor}
        canViewCosts={canViewExpenses}
        taxFacts={recordedTaxes}
      />

      {next && nextState && !nextState.available ? (
        <Alert tone="caution" title={`Cannot ${ACTION_LABELS[next].toLowerCase()} yet`}>
          {nextState.reason}
        </Alert>
      ) : null}

      {/*
        W2-I. "Check out" used to be offered whatever the deposit position was,
        and the refusal arrived from the database with the customer at the
        counter. The action is withheld and the three figures that decide it are
        named here instead, because "collect the deposit first" without an
        amount is another thing for the desk to go and work out.
      */}
      {depositBlocksCheckout ? (
        <Alert
          tone="caution"
          title="Collect the deposit before handing the vehicle over"
          actions={
            canRecordPayment ? (
              <Button size="sm" variant="secondary" onClick={() => setPayment('deposit')}>
                Collect deposit
              </Button>
            ) : null
          }
        >
          {money(checkoutDeposit.requiredMinor)} is required and{' '}
          {money(checkoutDeposit.availableMinor)} is available, leaving{' '}
          {money(checkoutDeposit.shortfallMinor)} outstanding. A manager can adjust or waive the
          requirement instead.
        </Alert>
      ) : null}

      {rental.status === 'cancelled' ? (
        <Alert
          tone="info"
          title="Cancelled"
          actions={
            canUpdate ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setFeeDraft(
                    cancellationFeeMinor > 0
                      ? minorToDecimalString(cancellationFeeMinor, currency)
                      : '',
                  )
                  setIsSettingFee(true)
                }}
              >
                {feeAdjustmentLabel(exceptionKind, isSettled)}
              </Button>
            ) : null
          }
        >
          {rental.cancellation_reason ? <p>{rental.cancellation_reason}</p> : null}
          <p>
            {!isSettled
              ? 'This booking still carries the hire that did not happen, so the customer’s account shows everything paid as refundable. Settling it clears the charge.'
              : exceptionSummary(cancellationFeeMinor)}
          </p>
        </Alert>
      ) : null}

      {/*
       * The warning public.rental_reschedule has always assumed was here.
       *
       * Moving a booking's dates updates its day count and deliberately leaves
       * the charges alone, so that nudging a block on a calendar cannot rewrite
       * what a customer was quoted; substituting a vehicle now carries the new
       * car's rate across for the same reason, and likewise does not touch the
       * money. Both leave the base charge disagreeing with the booking, and
       * until now nothing said so.
       *
       * Repricing stays a decision: this shows both figures and offers a
       * button, rather than quietly making one of them true.
       */}
      {mismatch && canReprice ? (
        <Alert tone="caution" title="The charge does not match this booking">
          <p>
            {mismatch.days} {mismatch.days === 1 ? 'day' : 'days'} at{' '}
            {money(mismatch.dailyRateMinor)} comes to {money(mismatch.expectedMinor)}; the base
            charge on this contract is {money(mismatch.chargedMinor)}.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              isLoading={reprice.isPending}
              onClick={() => reprice.mutate()}
            >
              Reprice to {money(mismatch.expectedMinor)}
            </Button>
            <span className="text-ink-subtle text-[0.75rem]">
              Extensions, extras and discounts are left as they are.
            </span>
          </div>
          {reprice.error ? (
            <p className="text-critical-700 mt-2 text-[0.8125rem]">
              {toErrorMessage(reprice.error)}
            </p>
          ) : null}
        </Alert>
      ) : null}

      <RentalLifecycleProgress
        status={rental.status}
        hasCustomer={Boolean(board?.customer_id)}
        hasPrimaryDriver={drivers.some((driver) => driver.driver_role === 'primary')}
        hasAgreement={hasLiveContract}
        pickedUpAt={rental.picked_up_at}
        returnedAt={rental.returned_at}
        paymentStatus={rental.payment_status}
        amountDueMinor={rental.balance_due_minor}
        depositPosition={depositPosition}
        currency={rental.currency}
        factsState={lifecycleFactsState}
        onRetryFacts={retryLifecycleFacts}
        onSelectTab={(next) =>
          setParams(
            (params) => {
              const updated = new URLSearchParams(params)
              if (next === 'overview') updated.delete('tab')
              else updated.set('tab', next)
              return updated
            },
            { replace: true },
          )
        }
      />

      <RentalTabs
        tab={tab}
        onChange={(next) =>
          setParams(
            (params) => {
              const updated = new URLSearchParams(params)
              if (next === 'overview') updated.delete('tab')
              else updated.set('tab', next)
              return updated
            },
            { replace: true },
          )
        }
        counts={{ financials: lines.length }}
      />

      {/*
       * The return review, where the desk actually closes a rental.
       *
       * On Overview and not behind a tab of its own, because reviewing these
       * charges is a step in bringing a vehicle back rather than a separate
       * piece of finance work. It appears once the vehicle is back and stays
       * afterwards as the record of what was decided, so a customer ringing
       * next week about a fuel charge is answered from the same screen.
       */}
      {tab === 'overview' && showChargeReview ? (
        <ReturnChargeReview
          rows={chargeReviewRows}
          isLoading={chargeReviewQuery.isPending}
          loadError={chargeReviewQuery.error ? toErrorMessage(chargeReviewQuery.error) : null}
          currency={currency}
          locale={locale}
          timeZone={timeZone}
          canDecide={canDecideProposedCharge && rentalIsOpen}
          canAssessDamage={canAssessDamage}
          damagePolicyAgreed={damagePolicyAgreed}
          incidents={rentalIncidentsQuery.data ?? []}
          incidentsLoading={rentalIncidentsQuery.isPending}
          distance={{
            pickupOdometer: rental.pickup_odometer,
            returnOdometer: rental.return_odometer,
            unit: rental.distance_unit,
          }}
          isDeciding={
            confirmProposedCharge.isPending ||
            waiveProposedCharge.isPending ||
            proposeDamageCharge.isPending
          }
          onConfirm={(decision) =>
            confirmProposedCharge.mutateAsync({
              proposalId: decision.proposalId,
              amountMinor: decision.amountMinor,
              reason: decision.reason,
              taxIds: null,
            })
          }
          onWaive={(decision) => waiveProposedCharge.mutateAsync(decision)}
          onAssessDamage={(assessment) => proposeDamageCharge.mutateAsync(assessment)}
          assessedIncidentIds={(damageAssessmentsQuery.data ?? []).map((a) => a.incident_id)}
        />
      ) : null}

      {/*
       * RC-UAT-002. Damage assessments, as a section of their own.
       *
       * BELOW THE CHARGE REVIEW AND SEPARATE FROM IT, because an assessment
       * and a charge are different events. The review is what the desk has to
       * DECIDE; this is what the agency FOUND, whether or not the customer
       * ever owed anything for it. An assessment covered in full by the agreed
       * protection correctly produces no charge, appears in no review, and
       * before this section had nowhere at all to appear.
       *
       * Shown whenever the rental has an incident or an assessment, and empty
       * rather than absent: "nothing was assessed" and "an assessment you
       * cannot see" are indistinguishable when the card is missing, which is
       * exactly how the defect reached the owner.
       */}
      {tab === 'overview' &&
      ((damageAssessmentsQuery.data?.length ?? 0) > 0 ||
        (rentalIncidentsQuery.data?.length ?? 0) > 0) ? (
        <DamageAssessments
          assessments={damageAssessmentsQuery.data ?? []}
          isLoading={damageAssessmentsQuery.isPending}
          currency={currency}
          locale={locale}
          timeZone={timeZone}
        />
      ) : null}

      {tab === 'overview' ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="The hire" />
            <CardBody>
              <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                <Detail label="Collection">{when(rental.starts_at)}</Detail>
                <Detail label="Return">
                  {when(rental.ends_at)}
                  {rental.original_ends_at && rental.original_ends_at !== rental.ends_at ? (
                    <span className="text-ink-subtle block text-[0.75rem]">
                      Originally {when(rental.original_ends_at)}
                    </span>
                  ) : null}
                </Detail>
                <Detail label="Collected from">{collectionPlace(rental, organization)}</Detail>
                <Detail label="Returned to">{returnPlace(rental, organization)}</Detail>
                <Detail label="Days charged">{rental.billable_days ?? '—'}</Detail>
                <Detail label="Vehicle">
                  {board ? (
                    <Link to={vehicleDetailPath(board.vehicle_id)} className="hover:underline">
                      {vehicleLabel}
                    </Link>
                  ) : (
                    '—'
                  )}
                </Detail>
              </dl>

              {rental.notes ? (
                <div className="border-line mt-4 border-t pt-3">
                  <p className="text-ink-subtle text-[0.75rem]">Notes</p>
                  <p className="text-ink mt-1 text-[0.8125rem] whitespace-pre-wrap">
                    {rental.notes}
                  </p>
                </div>
              ) : null}
            </CardBody>
          </Card>

          <Card id="rental-people">
            <CardHeader
              title="People"
              description="The renter signs and pays. The drivers are who may take the keys."
            />
            <CardBody className="space-y-3">
              {board ? (
                <Person
                  name={board.customer_name}
                  role="Renter"
                  to={customerDetailPath(board.customer_id)}
                />
              ) : null}

              {drivers.map((driver) => (
                <Person
                  key={driver.id}
                  name={driver.customer?.display_name ?? 'Unknown'}
                  role={driver.driver_role === 'primary' ? 'Primary driver' : 'Additional driver'}
                  to={customerDetailPath(driver.customer_id)}
                  detail={
                    driver.license_number
                      ? `Licence ${driver.license_number}${driver.license_expires_on ? `, expires ${driver.license_expires_on}` : ''}`
                      : null
                  }
                />
              ))}

              {drivers.length === 0 ? (
                <Alert tone="caution" title="Nobody is named as the driver">
                  A reservation cannot be confirmed until a primary driver is on the contract.
                </Alert>
              ) : null}
            </CardBody>
          </Card>
        </div>
      ) : null}

      {tab === 'financials' ? (
        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Charges"
              description="What the contract totals to. Every figure comes from these lines."
            />
            <CardBody className="space-y-4">
              <ChargesPanel
                lines={lines}
                currency={currency}
                locale={locale}
                timeZone={timeZone}
                isFinalized={isFinalized}
                canRemove={canUpdate}
                canReverse={canReverseCharge}
                isRemoving={removeCharge.isPending}
                isReversing={reverseCharge.isPending}
                optionalProductFacts={optionalProductTimelineQuery.data ?? []}
                optionalProductFactsState={
                  optionalProductTimelineQuery.isPending
                    ? 'loading'
                    : optionalProductTimelineQuery.isError
                      ? 'error'
                      : 'ready'
                }
                rentalCommenced={rentalCommenced}
                onRemove={(lineItemId) => void removeCharge.mutateAsync(lineItemId)}
                onReverse={(lineItemId, reason) =>
                  reverseCharge.mutateAsync({ lineItemId, reason })
                }
                error={removeCharge.error ? toErrorMessage(removeCharge.error) : null}
              />

              <QuoteTotals
                quote={quote}
                locale={locale}
                depositMinor={rental.deposit_minor}
                taxLabel={rental.tax_label}
              />

              {/*
                After the return this restates a charge that is already in the
                total above, which is the point: the breakdown says how that
                figure was reached — distance driven, what was included, the
                agreed rate — so a customer querying it gets an answer rather
                than a number.

                Before the return it is an estimate and sits outside the
                total, marked as one.
              */}
              <DistanceSummary
                position={distancePosition({
                  terms: {
                    pricingModel: rental.pricing_model,
                    dailyRateMinor: rental.daily_rate_minor,
                    baseChargeMinor: rental.base_charge_minor,
                    distanceRateMinor: rental.distance_rate_minor,
                    includedDistance: rental.included_distance,
                  },
                  billableDays: rental.billable_days ?? 0,
                  unit: rental.distance_unit,
                  pickupOdometer: rental.pickup_odometer,
                  returnOdometer: rental.return_odometer,
                  estimatedDistance: rental.estimated_distance,
                })}
                locale={locale}
                currency={rental.currency}
                showCaveat={rental.return_odometer === null}
              />

              {/*
                THE DECISION, READ BACK.

                It was being recorded and never shown. A record nobody can see
                is not evidence of anything -- the desk cannot check what was
                taken, and a customer asking "what did I agree to?" has nothing
                to be shown. The four states each read differently here, and
                "not recorded" says so rather than passing itself off as a
                decline.
              */}
              <section
                className="border-line space-y-1 rounded-md border p-3"
                aria-labelledby="rental-protection-decision"
              >
                <h3 id="rental-protection-decision" className="text-ink text-sm font-semibold">
                  Vehicle protection
                </h3>
                <p className="text-ink text-sm">
                  {PROTECTION_DECISION_LABELS[rental.protection_decision] ??
                    PROTECTION_DECISION_LABELS.not_recorded}
                  {protectionTerms?.product_name ? ` · ${protectionTerms.product_name}` : ''}
                </p>
                {rental.protection_decision_at ? (
                  <p className="text-ink-subtle text-xs">
                    Recorded{' '}
                    {formatDateTime(new Date(rental.protection_decision_at), { locale, timeZone })}{' '}
                    by a member of staff. This is not a customer signature.
                  </p>
                ) : null}
                {protectionTerms?.customer_excess_minor != null ? (
                  <p className="text-ink-subtle text-xs">
                    Customer excess{' '}
                    {formatMoney(protectionTerms.customer_excess_minor, rental.currency, {
                      locale,
                    })}
                    , as recorded at the time.
                  </p>
                ) : null}
              </section>

              <OptionalProductTimeline rentalId={rental.id} />

              {canUpdate && rental.status !== 'completed' && rental.status !== 'cancelled' ? (
                <OptionalProductPicker
                  rentalId={rental.id}
                  vehicleId={rental.vehicle_id}
                  rentalCommenced={rentalCommenced}
                />
              ) : null}

              {canUpdate && rental.status !== 'completed' && rental.status !== 'cancelled' ? (
                (optionalProductsQuery.data ?? []).length > 0 ? (
                  <details>
                    <summary className="text-brand-700 focus-visible:ring-brand-500 cursor-pointer list-none text-sm font-medium focus-visible:ring-2">
                      + Add custom charge
                    </summary>
                    <div className="mt-3">
                      <AddChargeForm
                        currency={rental.currency}
                        isPending={addCharge.isPending}
                        onAdd={(line) =>
                          addCharge.mutateAsync({
                            kind: line.kind,
                            description: line.description,
                            quantity: line.quantity,
                            unitAmountMinor: line.unitAmountMinor,
                            amountMinor: line.amountMinor,
                            isTaxable: line.isTaxable,
                            taxIds: line.taxIds ?? [],
                            sortOrder: lines.length,
                          })
                        }
                      />
                    </div>
                  </details>
                ) : (
                  <AddChargeForm
                    currency={rental.currency}
                    isPending={addCharge.isPending}
                    onAdd={(line) =>
                      addCharge.mutateAsync({
                        kind: line.kind,
                        description: line.description,
                        quantity: line.quantity,
                        unitAmountMinor: line.unitAmountMinor,
                        amountMinor: line.amountMinor,
                        isTaxable: line.isTaxable,
                        taxIds: line.taxIds ?? [],
                        sortOrder: lines.length,
                      })
                    }
                  />
                )
              ) : null}
            </CardBody>
          </Card>

          {/* The deposit sits above the money it is not part of: it is the
              customer's money held, never the agency's income. */}
          <DepositPanel
            currency={rental.currency}
            locale={locale}
            timeZone={timeZone}
            position={depositPosition}
            releases={depositReleasesQuery.data ?? []}
            isLoading={depositQuery.isPending}
            canManageDeposits={canManageDeposits}
            {...(canManageDeposits && rental.status === 'reserved'
              ? { onAdjustRequirement: () => setIsChangingDepositRequirement(true) }
              : {})}
            hasOutstandingCharges={depositEligibleCharges.length > 0}
            /*
             * Section 7.3. A returned or completed rental reports a
             * refunded deposit as concluded rather than as a shortfall.
             * `returned_at` counts as well as the status, because a
             * physically returned rental awaiting administrative
             * completion is finished as far as its deposit goes.
             */
            isConcluded={
              rental.status === 'completed' ||
              rental.status === 'cancelled' ||
              rental.returned_at !== null
            }
            actorNames={actorNames}
            requirementHistory={depositRequirementHistoryQuery.data ?? []}
            isRequirementHistoryLoading={depositRequirementHistoryQuery.isPending}
            {...(canRecordPayment ? { onCollect: () => setPayment('deposit') } : {})}
            {...(canManageDeposits
              ? {
                  onApply: () => setDepositAction('apply'),
                  onAuthorizeRelease: () => setDepositAction('authorize'),
                  /*
                   * RC-UAT-008. There is one route now. The ordinary refund
                   * dialog is not a fallback any more: the database refuses an
                   * unauthorized deposit refund by any route, so a button that
                   * opened it could only ever end in a refusal.
                   */
                  onRecordRefund: () => setIsSettlingRelease(true),
                  onCancelRelease: (releaseId: string) => {
                    void cancelDepositRelease
                      .mutateAsync({ releaseId })
                      .then(() => toast.success('The authorized return was cancelled.'))
                      .catch((failure: unknown) => toast.error(toErrorMessage(failure)))
                  },
                }
              : {})}
          />

          <PaymentsPanel
            rentalId={rentalId}
            currency={rental.currency}
            locale={locale}
            timeZone={timeZone}
            canRecord={canRecordPayment}
            canVoid={canVoidPayment}
            isCancelled={rental.status === 'cancelled'}
            onRecordCharge={() => setPayment('charge')}
            onTakeDeposit={() => setPayment('deposit')}
            onRefund={() => setPayment('refund')}
            onKeepOnAccount={() => {
              setKeepDraft(minorToDecimalString(Math.max(-rental.balance_due_minor, 0), currency))
              setIsKeeping(true)
            }}
            depositHeldMinor={rental.deposit_held_minor}
            depositAgreedMinor={rental.deposit_minor}
            balanceDueMinor={rental.balance_due_minor}
            canReverseDeduction={canManageDeposits}
          />

          {/* After the money, because it explains how the figures above came
              to be what they are rather than adding to them. */}
          <AmendmentHistory
            rentalId={rentalId}
            currency={currency}
            locale={locale}
            timeZone={timeZone}
          />

          {/* Below payments, because what the customer owes is settled before
              what the hire cost the agency is even relevant. */}
          {canViewExpenses ? (
            <RentalCostPanel
              rentalId={rentalId}
              locale={locale}
              canRecord={canRecordExpense && rental.status !== 'cancelled'}
            />
          ) : null}
        </div>
      ) : null}

      {tab === 'inspections' ? (
        <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
          <Card>
            <CardHeader
              title="Hand-over"
              description="The condition the vehicle left in, and the condition it came back in."
            />
            <CardBody>
              <dl className="space-y-3">
                <Detail label="Collected">
                  {rental.picked_up_at ? when(rental.picked_up_at) : 'Not yet'}
                </Detail>
                <Detail label="Odometer out" icon={Gauge}>
                  {rental.pickup_odometer === null
                    ? '—'
                    : `${rental.pickup_odometer.toLocaleString(locale)} ${distanceUnit}`}
                </Detail>
                <Detail label={`${energy} out`} icon={EnergyIcon}>
                  {rental.pickup_fuel_percent === null ? '—' : `${rental.pickup_fuel_percent}%`}
                </Detail>
                {rental.pickup_condition_notes ? (
                  <Detail label="Condition out">{rental.pickup_condition_notes}</Detail>
                ) : null}

                <Detail label="Returned">
                  {rental.returned_at ? when(rental.returned_at) : 'Not yet'}
                </Detail>
                <Detail label="Odometer in" icon={Gauge}>
                  {rental.return_odometer === null
                    ? '—'
                    : `${rental.return_odometer.toLocaleString(locale)} ${distanceUnit}`}
                </Detail>
                <Detail label={`${energy} in`} icon={EnergyIcon}>
                  {rental.return_fuel_percent === null ? '—' : `${rental.return_fuel_percent}%`}
                </Detail>
                {rental.return_condition_notes ? (
                  <Detail label="Condition in">{rental.return_condition_notes}</Detail>
                ) : null}

                {rental.pickup_odometer !== null && rental.return_odometer !== null ? (
                  <Detail label="Distance covered" icon={Gauge}>
                    {(rental.return_odometer - rental.pickup_odometer).toLocaleString(locale)}{' '}
                    {distanceUnit}
                  </Detail>
                ) : null}
              </dl>

              {canUpdate && (state('check-out').available || state('check-in').available) ? (
                <Button
                  variant="secondary"
                  className="mt-4 w-full"
                  onClick={() => setHandover(state('check-out').available ? 'pickup' : 'return')}
                >
                  {state('check-out').available ? 'Check out' : 'Record return'}
                </Button>
              ) : null}
            </CardBody>
          </Card>

          <ConditionPhotos
            rentalId={rentalId}
            canUpload={canManagePhotos}
            canDelete={canRemovePhotos}
            locale={locale}
            timeZone={timeZone}
          />
        </div>
      ) : null}

      {tab === 'documents' ? (
        <div className="max-w-2xl space-y-4">
          <ContractPanel
            rentalId={rentalId}
            organizationId={organization.id}
            canIssue={canUpdate && state('issue-contract').available}
            canIssueReason={state('issue-contract').reason}
            locale={locale}
            timeZone={timeZone}
          />
          {/*
            Beside the contract rather than on the money tab: both are
            documents the agency issues and freezes, and somebody looking for
            "what did we send the customer" looks in one place.
          */}
          <InvoicePanel
            rentalId={rentalId}
            canIssue={canIssueInvoice}
            canCorrect={canCorrectInvoice}
            unavailableReason={
              canIssueInvoice ? undefined : 'Your role cannot issue invoices for this agency.'
            }
            locale={locale}
            timeZone={timeZone}
          />

          {/* WP9: the two exceptions a booking can run into that the product
              had no honest way to record. Both are manager decisions, and the
              controls are hidden rather than shown-and-refused. */}
          <RentalExceptions
            rental={rental}
            canRecord={canReverseCharge}
            distanceUnit={distanceUnit}
          />

          {/* WP10: "did they get the invoice?" used to have no answer. */}
          <RentalMessageLog rentalId={rentalId} locale={locale} timeZone={timeZone} />
        </div>
      ) : null}

      {handover ? (
        <HandoverDialog
          open
          onOpenChange={(open) => (open ? undefined : setHandover(null))}
          rentalId={rentalId}
          phase={handover}
          timeZone={timeZone}
          distanceUnit={distanceUnit}
          currentOdometer={handover === 'pickup' ? null : rental.pickup_odometer}
          fuelType={vehicleQuery.data?.fuel_type ?? null}
          vehicleId={rental.vehicle_id}
          readings={readingsQuery.data ?? null}
          readingsPending={readingsQuery.isPending}
          readingsUnavailable={readingsQuery.isError}
          checkoutOdometer={rental.pickup_odometer}
          checkoutEnergyPercent={rental.pickup_fuel_percent}
          checkoutRecordedAt={rental.picked_up_at}
          locale={locale}
          currency={rental.currency}
          startsAt={rental.starts_at}
          currentDailyRateMinor={rental.daily_rate_minor}
          protectionPackages={protectionPackages}
          agreedProtection={agreedProtection}
          protectionCatalogueState={protectionCatalogueState}
          currentProtectionDecision={rental.protection_decision ?? null}
        />
      ) : null}

      {isSettlingRelease && payableReleases.length > 0 ? (
        <SettleReleaseDialog
          open
          onOpenChange={(open) => (open ? undefined : setIsSettlingRelease(false))}
          currency={rental.currency}
          locale={locale}
          timeZone={timeZone}
          releases={payableReleases}
        />
      ) : null}

      {depositAction ? (
        <DepositActionDialog
          open
          onOpenChange={(open) => (open ? undefined : setDepositAction(null))}
          rentalId={rentalId}
          currency={rental.currency}
          locale={locale}
          intent={depositAction}
          availableMinor={depositPosition.available_minor}
          outstandingBalanceMinor={Math.max(rental.balance_due_minor, 0)}
          charges={depositEligibleCharges}
        />
      ) : null}

      {isChangingDepositRequirement ? (
        <DepositRequirementDialog
          open
          onOpenChange={setIsChangingDepositRequirement}
          rentalId={rentalId}
          currency={rental.currency}
          locale={locale}
          currentRequiredMinor={depositPosition.required_minor}
        />
      ) : null}

      {payment ? (
        <PaymentDialog
          open
          onOpenChange={(open) => (open ? undefined : setPayment(null))}
          rentalId={rentalId}
          currency={rental.currency}
          locale={locale}
          timeZone={timeZone}
          balanceDueMinor={rental.balance_due_minor}
          depositHeldMinor={rental.deposit_held_minor}
          depositOutstandingMinor={depositPosition.outstanding_minor}
          depositAvailableMinor={depositPosition.available_minor}
          intent={payment}
        />
      ) : null}

      {isExtending ? (
        <ExtendDialog
          open
          onOpenChange={setIsExtending}
          rentalId={rentalId}
          vehicleId={rental.vehicle_id}
          currentEndsAt={rental.ends_at}
          startsAt={rental.starts_at}
          dailyRateMinor={rental.daily_rate_minor}
          currency={rental.currency}
          locale={locale}
          timeZone={timeZone}
        />
      ) : null}

      {isSubstituting ? (
        <SubstituteVehicleDialog
          open
          onOpenChange={setIsSubstituting}
          rentalId={rentalId}
          currentVehicleLabel={vehicleLabel}
          startsAt={rental.starts_at}
          endsAt={rental.ends_at}
          locale={locale}
          currency={rental.currency}
          currentDailyRateMinor={rental.daily_rate_minor}
          hasLiveContract={hasLiveContract}
        />
      ) : null}

      <ConfirmDialog
        open={isCancelling}
        onOpenChange={(open) => {
          setIsCancelling(open)
          if (!open) {
            setCancelReason('')
            setCancelFee('')
            setCancelTaxIds(null)
          }
        }}
        title="Cancel this reservation"
        description="The vehicle is released for these dates. The contract and any money already taken stay on the record; the hire charge is cleared, because it is not happening."
        confirmLabel="Cancel reservation"
        isPending={cancelRental.isPending}
        onConfirm={() => void confirmCancel()}
      >
        <div className="space-y-3">
          <Field label="Why" hint="Kept with the contract so the history explains itself.">
            <Input
              value={cancelReason}
              onChange={(event) => setCancelReason(event.target.value)}
              maxLength={500}
              placeholder="Customer's flight was cancelled"
            />
          </Field>

          <Field
            label="Cancellation fee"
            hint="Leave empty if no fee applies. Existing payment remains part of the rental settlement."
          >
            <Input
              value={cancelFee}
              onChange={(event) => setCancelFee(event.target.value)}
              inputMode="decimal"
              placeholder="0.00"
            />
          </Field>

          <TaxSelectionControl
            selectedTaxIds={cancelTaxIds}
            onChange={setCancelTaxIds}
            label="Cancellation fee taxes"
          />
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={isKeeping}
        onOpenChange={setIsKeeping}
        title="Keep this on the customer’s account"
        description="It comes off this booking and is held against this customer instead, ready to go on their next hire. No money leaves the till."
        confirmLabel="Keep on account"
        isPending={moveToAccount.isPending}
        onConfirm={() => void confirmKeep()}
      >
        <Field label="Amount" hint="Anything you do not keep stays on this booking to refund.">
          <Input
            value={keepDraft}
            onChange={(event) => setKeepDraft(event.target.value)}
            inputMode="decimal"
            placeholder="0.00"
            autoFocus
          />
        </Field>
      </ConfirmDialog>

      <ConfirmDialog
        open={isSettingFee}
        onOpenChange={(open) => {
          setIsSettingFee(open)
          if (!open) setFeeTaxIds(null)
        }}
        title={exceptionKind === 'no_show' ? 'No-show fee' : 'Cancellation fee'}
        description={CANCELLATION_FEE_DIALOG_DESCRIPTION}
        confirmLabel="Save"
        isPending={setCancellationFee.isPending}
        onConfirm={() => void confirmFee()}
      >
        <Field
          label={exceptionKind === 'no_show' ? 'No-show fee' : 'Cancellation fee'}
          hint={
            exceptionKind === 'no_show'
              ? 'Leave empty to apply no no-show fee.'
              : 'Leave empty to apply no cancellation fee.'
          }
        >
          <Input
            value={feeDraft}
            onChange={(event) => setFeeDraft(event.target.value)}
            inputMode="decimal"
            placeholder="0.00"
            autoFocus
          />
        </Field>
        <TaxSelectionControl
          selectedTaxIds={feeTaxIds}
          onChange={setFeeTaxIds}
          label={exceptionKind === 'no_show' ? 'No-show fee taxes' : 'Cancellation fee taxes'}
        />
      </ConfirmDialog>

      <ConfirmDialog
        open={isDeleting}
        onOpenChange={setIsDeleting}
        title="Delete this draft"
        description="Nothing has been issued or paid against it, so there is no history to keep. This cannot be undone."
        confirmLabel="Delete draft"
        isPending={deleteRental.isPending}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  )
}

function Detail({
  label,
  icon: Icon,
  children,
}: {
  label: string
  /** Decorative. The label is always rendered beside it. */
  icon?: LucideIcon
  children: React.ReactNode
}) {
  return (
    <div>
      <dt className="text-ink-subtle inline-flex items-center gap-1.5 text-[0.75rem]">
        {Icon ? <Icon className="size-4 shrink-0" aria-hidden="true" /> : null}
        {label}
      </dt>
      <dd className="text-ink mt-0.5 text-[0.8125rem]">{children}</dd>
    </div>
  )
}

function Person({
  name,
  role,
  to,
  detail,
}: {
  name: string
  role: string
  to: string
  detail?: string | null
}) {
  return (
    <div className="border-line flex items-center gap-3 rounded-md border px-3 py-2.5">
      <UserRound className="text-ink-subtle size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <Link
          to={to}
          className="text-ink block truncate text-[0.8125rem] font-medium hover:underline"
        >
          {name}
        </Link>
        <p className="text-ink-subtle truncate text-[0.75rem]">
          {role}
          {detail ? ` · ${detail}` : ''}
        </p>
      </div>
    </div>
  )
}
