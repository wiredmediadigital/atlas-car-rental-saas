import { ArrowLeft, ArrowRight, Check, TriangleAlert, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { paths, rentalDetailPath } from '@/app/routes/paths'
import { chosenOr } from '@/pages/selection-defaults'
import {
  Alert,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  Field,
  Input,
  PageHeader,
  Textarea,
  useToast,
} from '@/components/ui'
import { DriverLicenceBadge } from '@/features/customers/components/CustomerBadges'
import { AddChargeForm } from '@/features/rentals/components/AddChargeForm'
import { OptionalProductIcon } from '@/features/rentals/components/OptionalProductIcon'
import { useOptionalProducts } from '@/features/rentals/queries'
import { OPTIONAL_PRODUCT_BASIS_LABELS } from '@/features/rentals/optional-products'
import {
  RentalEligibilityAdvisory,
  type EligibilityPerson,
} from '@/features/customers/components/RentalEligibilityAdvisory'
import { CustomerPicker } from '@/features/rentals/components/CustomerPicker'
import { DistanceSummary } from '@/features/rentals/components/DistanceSummary'
import { QuoteSummary } from '@/features/rentals/components/QuoteSummary'
import { VehiclePicker } from '@/features/rentals/components/VehiclePicker'
import { TaxSelectionControl } from '@/features/taxes/components/TaxSelectionControl'
import { useOrganizationTaxes } from '@/features/taxes/queries'
import {
  baseRentalLine,
  billableDays,
  describeDayRounding,
  quoteFromLinesWithTaxes,
  type QuoteLine,
} from '@/features/rentals/pricing'
import {
  PRICING_MODEL_LABELS,
  describePricing,
  distancePosition,
  pricingModelUses,
  timeChargeMinor,
  type DistancePricingTerms,
} from '@/features/rentals/distance-pricing'
import {
  PRICING_MODEL_EXPLANATIONS,
  incompletePricingSource,
  inheritedPricingTerms,
  normalisePricingTerms,
  pricingTermsDiffer,
  requiresEstimatedDistance,
} from '@/features/rentals/vehicle-pricing'
import type { RentalPricingModel } from '@/types/database'
import {
  useAvailableVehicles,
  useCreateRental,
  useDriverAvailability,
  usePeriodConflicts,
} from '@/features/rentals/queries'
import { useVehicle, useResolvedDeposit } from '@/features/vehicles/queries'
import { useDistanceUnit } from '@/features/workspace/useOrganizationSettings'
import { useOrganizationSettings } from '@/features/workspace/useOrganizationSettings'
import { useComplianceOptions } from '@/features/workspace/useOrganizationSettings'
import { useOrganization, usePermission } from '@/features/workspace/workspace-context'
import { formatDateTime } from '@/lib/datetime/format'
import {
  addDaysInTimeZone,
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
} from '@/lib/datetime/timezone'
import { formatMoney, minorToDecimalString, parseMoneyToMinor } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'
import { cn } from '@/lib/utils/cn'
import type { CustomerDirectoryEntry, VehicleFleetEntry } from '@/types/database'

/**
 * Writing a new rental.
 *
 * The order of the steps is the order the facts actually depend on each other:
 * the period decides which vehicles are free, the vehicle sets the rate, the
 * people decide who may drive, and only then is there something to price. A
 * single long form would let somebody pick a car before saying when they want
 * it, and then quietly take it away again.
 */

type Step = 'period' | 'vehicle' | 'people' | 'pricing' | 'review'

interface Prefill {
  readonly vehicleId: string | null
  readonly startsAt: Date | null
  readonly endsAt: Date | null
}

/**
 * Context handed over from the Calendar.
 *
 * Only a vehicle id and two timestamps travel — nothing about a customer — and
 * every one of them is treated as a suggestion. The period is re-validated
 * here, the vehicle has to survive the same availability check any other choice
 * would, and if it does not the flow says so rather than booking something the
 * database would refuse.
 */
function readPrefill(params: URLSearchParams): Prefill {
  const parse = (value: string | null): Date | null => {
    if (!value) return null
    const instant = new Date(value)
    return Number.isNaN(instant.getTime()) ? null : instant
  }

  const startsAt = parse(params.get('from'))
  const endsAt = parse(params.get('to'))
  const isValidPeriod = startsAt !== null && endsAt !== null && endsAt > startsAt

  return {
    vehicleId: params.get('vehicle'),
    startsAt: isValidPeriod ? startsAt : null,
    endsAt: isValidPeriod ? endsAt : null,
  }
}

const STEPS: ReadonlyArray<{ key: Step; label: string; hint: string }> = [
  { key: 'period', label: 'Period', hint: 'When the vehicle goes out and comes back' },
  { key: 'vehicle', label: 'Vehicle', hint: 'What is free for those dates' },
  { key: 'people', label: 'People', hint: 'Who is renting and who is driving' },
  { key: 'pricing', label: 'Pricing', hint: 'What the customer is charged' },
  { key: 'review', label: 'Review', hint: 'Check it, then book it' },
]

export function RentalNewPage() {
  const organization = useOrganization()
  const compliance = useComplianceOptions()
  const settingsQuery = useOrganizationSettings()
  const distanceUnit = useDistanceUnit()
  const navigate = useNavigate()
  const toast = useToast()
  const createRental = useCreateRental()
  const optionalProductsQuery = useOptionalProducts()

  const zone = organization.time_zone
  const locale = organization.locale
  const currency = organization.default_currency

  const [searchParams] = useSearchParams()
  const [prefill] = useState<Prefill>(() => readPrefill(searchParams))

  // Arriving from the board with a slot chosen, the period is already answered,
  // so the flow opens on the vehicle — where its availability is re-checked.
  const [step, setStep] = useState<Step>(prefill.startsAt ? 'vehicle' : 'period')

  // Sensible opening dates: tomorrow morning, back three days later. Typed in
  // the agency's own zone, which is the only zone the desk thinks in.
  const [startsAtLocal, setStartsAtLocal] = useState(() =>
    prefill.startsAt
      ? toDateTimeLocalValue(prefill.startsAt, zone)
      : toDateTimeLocalValue(addDaysInTimeZone(new Date(), zone, 1), zone)
          .slice(0, 11)
          .concat('09:00'),
  )
  const [endsAtLocal, setEndsAtLocal] = useState(() =>
    prefill.endsAt
      ? toDateTimeLocalValue(prefill.endsAt, zone)
      : toDateTimeLocalValue(addDaysInTimeZone(new Date(), zone, 4), zone)
          .slice(0, 11)
          .concat('09:00'),
  )
  const [pickupLocation, setPickupLocation] = useState('')
  const [returnLocation, setReturnLocation] = useState('')

  const [vehicle, setVehicle] = useState<VehicleFleetEntry | null>(null)
  const [renter, setRenter] = useState<CustomerDirectoryEntry | null>(null)
  /*
   * `undefined` means the desk has not chosen, so the renter is offered as the
   * primary driver when they are free. `null` means they chose nobody.
   *
   * Derived during render rather than synced into state by an effect: the
   * effect wrote state while rendering, which cascades a second render, and
   * the renter being free is a fact about the query rather than an event.
   */
  const [primaryDriverChoice, setPrimaryDriverChoice] = useState<
    CustomerDirectoryEntry | null | undefined
  >(undefined)
  const [additionalDrivers, setAdditionalDrivers] = useState<CustomerDirectoryEntry[]>([])

  /*
   * THE AGREED TERMS COME FROM THE VEHICLE, AS ONE VALUE.
   *
   * These five fields used to be five pieces of state with two different
   * "has somebody touched this" latches between them, and the latches
   * disagreed: changing the chosen vehicle reloaded the pricing model and the
   * figures that belong to it, but left the previous vehicle's day rate
   * behind. A starting-charge hire does not show a day-rate box, so the stale
   * figure was invisible — and the contract refuses a starting-charge rental
   * carrying a day rate. The desk met "the agreed pricing does not add up"
   * with nothing on the screen to correct. Switching between two vehicles on
   * the SAME model reloaded nothing at all and booked the second vehicle at
   * the first one's rates, silently, which is worse.
   *
   * So: one seed, keyed on which vehicle the figures came from, and an
   * explicit decision to negotiate. `pricedFromVehicleId` is that key — not a
   * boolean, because the question is never "has this been touched" but
   * "whose price list is this".
   */
  const [dailyRate, setDailyRate] = useState('')
  const [baseCharge, setBaseCharge] = useState('')
  const [distanceRate, setDistanceRate] = useState('')
  const [includedDistance, setIncludedDistance] = useState('')
  const [pricingModel, setPricingModel] = useState<RentalPricingModel>('daily')
  const [estimatedDistance, setEstimatedDistance] = useState('')
  const [pricedFromVehicleId, setPricedFromVehicleId] = useState<string | null>(null)
  /*
   * Why the chosen vehicle cannot be quoted, when it cannot. Held in state
   * rather than derived, because the reason comes from the row that was read
   * and the row is not kept once the fields are loaded.
   */
  const [pricingProblem, setPricingProblem] = useState<string | null>(null)
  const [isNegotiating, setIsNegotiating] = useState(false)
  const [vehicleAwaitingConfirmation, setVehicleAwaitingConfirmation] =
    useState<VehicleFleetEntry | null>(null)
  const [baseTaxIds, setBaseTaxIds] = useState<readonly string[] | null>(null)
  const [extraLines, setExtraLines] = useState<QuoteLine[]>([])
  const [selectedProducts, setSelectedProducts] = useState<Record<string, number>>({})
  const [notes, setNotes] = useState('')
  const [prefillResolved, setPrefillResolved] = useState(prefill.vehicleId === null)

  const startsAt = useMemo(() => fromDateTimeLocalValue(startsAtLocal, zone), [startsAtLocal, zone])
  const endsAt = useMemo(() => fromDateTimeLocalValue(endsAtLocal, zone), [endsAtLocal, zone])
  const periodIsValid = Boolean(startsAt && endsAt && endsAt > startsAt)

  const settings = settingsQuery.data
  const taxesQuery = useOrganizationTaxes()
  const activeTaxes = (taxesQuery.data ?? []).filter((tax) => tax.archived_at === null)
  const selectedBaseTaxIds = baseTaxIds ?? activeTaxes.map((tax) => tax.tax_id)

  /**
   * Loads a vehicle's own price list into the form, whole.
   *
   * All five figures together, every time, so the form can never hold a
   * mixture of two vehicles' terms. A figure the model does not use is
   * cleared rather than left: `app.set_rental_pricing_terms` clears it on the
   * way into the database too, and the screen should show what will be
   * agreed.
   */
  const loadVehiclePricing = (source: VehicleFleetEntry) => {
    /*
     * A vehicle whose pricing cannot be read is refused here, not priced at
     * nought. This is the correction to the defect that produced a $0 rental
     * from a $30 vehicle: the row arrived without `pricing_model`, the
     * normaliser cleared the day rate, and nobody was told.
     */
    const problem = incompletePricingSource(source)
    if (problem !== null) {
      setPricingProblem(problem)
      setPricingModel('daily')
      setDailyRate('')
      setBaseCharge('')
      setDistanceRate('')
      setIncludedDistance('')
      return
    }
    setPricingProblem(null)

    const inherited = inheritedPricingTerms(source)
    setPricingModel(inherited.pricingModel)
    setDailyRate(
      inherited.dailyRateMinor ? minorToDecimalString(inherited.dailyRateMinor, currency) : '',
    )
    setBaseCharge(
      inherited.baseChargeMinor ? minorToDecimalString(inherited.baseChargeMinor, currency) : '',
    )
    setDistanceRate(
      inherited.distanceRateMinor
        ? minorToDecimalString(inherited.distanceRateMinor, currency)
        : '',
    )
    setIncludedDistance(inherited.includedDistance ? String(inherited.includedDistance) : '')
  }

  // The chosen vehicle's price list, reloaded whenever the chosen vehicle
  // changes. Nothing survives the change: that is the whole correction.
  if (vehicle && vehicle.vehicle_id !== pricedFromVehicleId) {
    loadVehiclePricing(vehicle)
    setPricedFromVehicleId(vehicle.vehicle_id)
    setIsNegotiating(false)
  }

  const days = periodIsValid && startsAt && endsAt ? billableDays(startsAt, endsAt) : 0
  const dailyRateMinor = parseMoneyToMinor(dailyRate || '0', currency) ?? 0
  const baseChargeMinor = parseMoneyToMinor(baseCharge || '0', currency) ?? 0
  const distanceRateMinor = parseMoneyToMinor(distanceRate || '0', currency) ?? 0
  const includedDistanceUnits = Number(includedDistance.replace(/\D/g, '') || 0)
  const estimatedDistanceUnits =
    estimatedDistance.trim() === '' ? null : Number(estimatedDistance.replace(/\D/g, '') || 0)
  /*
   * RD-2, section 6.5. The deposit follows the SELECTED VEHICLE through the
   * policy hierarchy -- vehicle, then its category, then the agency default --
   * and the database resolves it, because the same function decides what the
   * confirmation trigger freezes. Falling back to the agency default while no
   * vehicle is chosen is honest: that is genuinely what would apply.
   *
   * The browser never submits this figure as authoritative. `rental_confirm`
   * freezes whatever the server resolves, so a tampered client sees its own
   * number on screen and the agreed requirement is still the real one.
   */
  const resolvedDeposit = useResolvedDeposit(vehicle?.vehicle_id ?? undefined)
  const agencyDefaultDepositMinor = settings?.default_deposit_minor ?? 0
  const depositMinor = resolvedDeposit.data?.amountMinor ?? agencyDefaultDepositMinor
  const depositSource = resolvedDeposit.data?.source ?? null

  /*
   * Staff are told WHERE the number came from, because "why is this one
   * $1,000" is the first question a category or vehicle override raises at
   * the desk.
   */
  const DEPOSIT_SOURCE_SENTENCE: Record<string, string> = {
    vehicle: 'Set on this vehicle.',
    category: "Set on this vehicle's category.",
    agency: 'The agency default.',
    none: 'No deposit policy is configured.',
    legacy: 'Recorded before deposit policies existed.',
  }
  const depositPolicyHint =
    (vehicle && depositSource ? `${DEPOSIT_SOURCE_SENTENCE[depositSource] ?? ''} ` : '') +
    (vehicle
      ? 'Frozen when this reservation is confirmed, and the server decides it. '
      : 'The agency default, until a vehicle is chosen. ') +
    'A manager can adjust or waive it with a reason before checkout. Held money is separate from rental revenue.'

  /*
   * Normalised here, not only at the point of submission, so the quote on the
   * screen is arithmetic on the terms that will actually be agreed. A figure
   * belonging to another model is zero everywhere or nowhere.
   */
  const terms: DistancePricingTerms = useMemo(
    () =>
      normalisePricingTerms({
        pricingModel,
        dailyRateMinor,
        baseChargeMinor,
        distanceRateMinor,
        includedDistance: includedDistanceUnits,
      }),
    [pricingModel, dailyRateMinor, baseChargeMinor, distanceRateMinor, includedDistanceUnits],
  )
  const uses = pricingModelUses(pricingModel)

  /** The vehicle's own price list, for comparison and for resetting back to. */
  // Null when the vehicle cannot be priced at all, so the summary says why
  // rather than showing a confident set of zeros.
  const vehicleTerms = useMemo(
    () =>
      vehicle && incompletePricingSource(vehicle) === null ? inheritedPricingTerms(vehicle) : null,
    [vehicle],
  )
  const canNegotiate = usePermission('rentals.negotiate_pricing')
  const isNegotiated = vehicleTerms !== null && pricingTermsDiffer(terms, vehicleTerms)

  /*
   * A Model C hire bills the estimate up front, so confirming without one
   * would charge nothing for distance and surprise the customer with all of
   * it at return. A deliberate zero is an answer; a blank is not.
   */
  const needsEstimate = requiresEstimatedDistance(pricingModel)
  const estimateMissing = needsEstimate && estimatedDistanceUnits === null

  /*
   * The vehicle is priced in a currency this agency does not quote in.
   * Nothing in Pevvy converts between currencies, so the figures on the
   * contract would be a different quantity of money from the ones on the
   * fleet page.
   */
  const currencyMismatch = vehicle !== null && vehicle.currency !== currency

  /**
   * Choosing a vehicle, with one question asked first.
   *
   * A different vehicle brings its own price list, and the form reloads
   * wholesale — which is the correction, and which also throws away anything
   * negotiated. Thrown away silently it would be a rate somebody agreed with
   * a customer disappearing between two clicks, so it is asked about.
   */
  const chooseVehicle = (next: VehicleFleetEntry) => {
    if (vehicle && next.vehicle_id !== vehicle.vehicle_id && isNegotiated) {
      setVehicleAwaitingConfirmation(next)
      return
    }
    setVehicle(next)
  }

  /*
   * The hire charge: days at a rate, or one starting charge for the whole
   * contract. A starting charge is written with a quantity of 1 deliberately —
   * an extension adds days to this line's quantity, and multiplying a
   * one-time charge by the days would bill it again.
   */
  const timeMinor = timeChargeMinor(terms, days)
  const hireLine = useMemo<QuoteLine | null>(() => {
    if (days <= 0 || timeMinor <= 0) return null
    if (uses.baseCharge) {
      return {
        kind: 'base_rental',
        description: 'Starting charge',
        quantity: 1,
        unitAmountMinor: timeMinor,
        amountMinor: timeMinor,
        isTaxable: true,
      }
    }
    return baseRentalLine(days, dailyRateMinor)
  }, [days, timeMinor, uses.baseCharge, dailyRateMinor])

  const selectedOptionalProductRows = useMemo(
    () =>
      (optionalProductsQuery.data ?? []).filter(
        (product) =>
          selectedProducts[product.id] !== undefined &&
          product.currency === currency &&
          product.tax_ids.length === product.tax_version_ids.length,
      ),
    [optionalProductsQuery.data, selectedProducts, currency],
  )
  const optionalProductLines = useMemo(
    () =>
      selectedOptionalProductRows.map((product) => {
        const quantity =
          product.pricing_basis === 'per_day'
            ? days
            : product.pricing_basis === 'per_unit'
              ? (selectedProducts[product.id] ?? 1)
              : 1
        return {
          kind: product.charge_kind,
          description: product.name,
          quantity,
          unitAmountMinor: product.unit_price_minor,
          amountMinor: product.unit_price_minor * quantity,
          isTaxable: product.tax_ids.length > 0,
          taxIds: product.tax_ids,
        } satisfies QuoteLine
      }),
    [selectedOptionalProductRows, selectedProducts, days],
  )
  const lines = useMemo<QuoteLine[]>(
    () =>
      hireLine
        ? [{ ...hireLine, taxIds: selectedBaseTaxIds }, ...extraLines, ...optionalProductLines]
        : [...extraLines, ...optionalProductLines],
    [hireLine, extraLines, selectedBaseTaxIds, optionalProductLines],
  )

  /*
   * The distance position, for display only.
   *
   * It is NEVER added to `lines`. An estimate that became a quote line would
   * be posted as a charge by `createRental`, and then posted again for real
   * when the vehicle came back — the double count the work package warns
   * about. The screen shows it beside the total, marked as an estimate.
   */
  const distance = useMemo(
    () =>
      distancePosition({
        terms,
        billableDays: days,
        unit: distanceUnit,
        estimatedDistance: estimatedDistanceUnits,
      }),
    [terms, days, distanceUnit, estimatedDistanceUnits],
  )

  const quote = useMemo(
    () =>
      quoteFromLinesWithTaxes(
        lines,
        currency,
        activeTaxes.map((tax) => ({
          taxId: tax.tax_id,
          displayName: tax.display_name,
          ratePpm: tax.rate_ppm,
        })),
      ),
    [lines, currency, activeTaxes],
  )
  const taxDisplayLabel = activeTaxes
    .filter((tax) => selectedBaseTaxIds.includes(tax.tax_id))
    .map((tax) => tax.display_name)
    .join(' + ')

  /**
   * Resolving a vehicle handed over by the Calendar.
   *
   * The id is checked against `vehicles_available_between()` for the period
   * actually in the form — not the one that was in the link — so a car taken by
   * somebody else in the meantime is not silently pre-selected. Applied once;
   * afterwards the desk's own choice stands.
   */
  const prefillAvailability = useAvailableVehicles(
    prefill.vehicleId && periodIsValid && startsAt ? startsAt.toISOString() : null,
    prefill.vehicleId && periodIsValid && endsAt ? endsAt.toISOString() : null,
  )
  // Fetched by id rather than looked for in a page of the fleet: an agency with
  // more than a hundred vehicles would otherwise be told a perfectly free car
  // was no longer available, purely because it was not on the first page.
  const prefillVehicle = useVehicle(prefill.vehicleId ?? undefined)

  if (
    !prefillResolved &&
    prefill.vehicleId &&
    prefillAvailability.data !== undefined &&
    (prefillVehicle.data !== undefined || prefillVehicle.isError)
  ) {
    setPrefillResolved(true)
    if (prefillAvailability.data.includes(prefill.vehicleId) && prefillVehicle.data) {
      setVehicle(prefillVehicle.data)
    }
  }

  const prefillVehicleLost =
    prefillResolved && prefill.vehicleId !== null && vehicle === null && step === 'vehicle'

  const conflictsQuery = usePeriodConflicts(
    vehicle?.vehicle_id ?? null,
    startsAt?.toISOString() ?? null,
    endsAt?.toISOString() ?? null,
  )
  const conflicts = conflictsQuery.data ?? []

  const renterAvailabilityQuery = useDriverAvailability(
    renter ? [renter.customer_id] : [],
    startsAt?.toISOString() ?? null,
    endsAt?.toISOString() ?? null,
  )

  const primaryDriver = chosenOr(primaryDriverChoice, () =>
    renter && renterAvailabilityQuery.data?.[0]?.available === true ? renter : null,
  )

  const selectedDriverIds = useMemo(
    () =>
      [primaryDriver?.customer_id, ...additionalDrivers.map((driver) => driver.customer_id)].filter(
        (id): id is string => Boolean(id),
      ),
    [additionalDrivers, primaryDriver],
  )

  /*
   * W2-F05 and W2-F06. Everyone the commitment guard will check: the renter
   * and every driver. `app.guard_customer_eligibility_rental_commitment`
   * checks exactly this set, so the advisory and the refusal cannot disagree
   * about who it is about.
   */
  const eligibilityPeople: EligibilityPerson[] = useMemo(() => {
    const people: EligibilityPerson[] = []
    if (renter) people.push({ id: renter.customer_id, name: renter.display_name, role: 'renter' })
    if (primaryDriver && primaryDriver.customer_id !== renter?.customer_id) {
      people.push({
        id: primaryDriver.customer_id,
        name: primaryDriver.display_name,
        role: 'driver',
      })
    }
    for (const driver of additionalDrivers) {
      if (driver.customer_id === renter?.customer_id) continue
      if (driver.customer_id === primaryDriver?.customer_id) continue
      people.push({ id: driver.customer_id, name: driver.display_name, role: 'driver' })
    }
    return people
  }, [renter, primaryDriver, additionalDrivers])
  const driverAvailabilityQuery = useDriverAvailability(
    selectedDriverIds,
    startsAt?.toISOString() ?? null,
    endsAt?.toISOString() ?? null,
  )
  const driverAvailability = new Map(
    (driverAvailabilityQuery.data ?? []).map((entry) => [entry.customer_id, entry]),
  )
  const driverAvailabilityPending =
    selectedDriverIds.length > 0 && driverAvailabilityQuery.isPending
  const driverAvailabilityBlocked = selectedDriverIds.some(
    (id) => driverAvailability.get(id)?.available === false,
  )

  const canLeavePeriod = periodIsValid
  const canLeaveVehicle = vehicle !== null && !currencyMismatch
  const canLeavePeople =
    renter !== null &&
    primaryDriver !== null &&
    !driverAvailabilityPending &&
    !driverAvailabilityQuery.isError &&
    !driverAvailabilityBlocked
  const canLeavePricing = quote.totalMinor >= 0 && days > 0

  const stepIndex = STEPS.findIndex((entry) => entry.key === step)

  const goNext = () => {
    const next = STEPS[stepIndex + 1]
    if (next) setStep(next.key)
  }
  const goBack = () => {
    const previous = STEPS[stepIndex - 1]
    if (previous) setStep(previous.key)
  }

  const submit = async (confirm: boolean) => {
    if (!taxesQuery.data || taxesQuery.isError) {
      toast.error('Check the agency tax configuration')
      return
    }
    if (!startsAt || !endsAt || !vehicle || !renter || !primaryDriver) return

    /*
     * One key per attempt, minted here rather than inside the mutation: a key
     * generated there would be new on every retry, which is the same as
     * having none. A customer who clicks twice, or a connection that drops
     * after the contract was written, gets the booking that already exists
     * rather than a second one for the same hire.
     */
    const idempotencyKey = crypto.randomUUID()

    try {
      const rental = await createRental.mutateAsync({
        vehicleId: vehicle.vehicle_id,
        customerId: renter.customer_id,
        primaryDriverId: primaryDriver.customer_id,
        additionalDriverIds: additionalDrivers.map((driver) => driver.customer_id),
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        pickupLocation: pickupLocation.trim() || null,
        returnLocation: returnLocation.trim() || null,
        dailyRateMinor: terms.dailyRateMinor,
        billableDays: days,
        depositMinor,
        baseTaxIds: selectedBaseTaxIds,
        notes: notes.trim() || null,
        pricingModel: terms.pricingModel,
        baseChargeMinor: terms.baseChargeMinor,
        distanceRateMinor: terms.distanceRateMinor,
        includedDistance: terms.includedDistance,
        estimatedDistance: estimatedDistanceUnits,
        // The extras only. The hire charge is worked out by the database from
        // the agreed terms, so there is no second pricing engine here to
        // disagree with it.
        lines: extraLines,
        optionalProducts: selectedOptionalProductRows.map((product) => ({
          productId: product.id,
          quantity: product.pricing_basis === 'per_unit' ? selectedProducts[product.id]! : 1,
          expectedPriceMinor: product.unit_price_minor,
          expectedTaxVersionIds: product.tax_version_ids,
          requestId: crypto.randomUUID(),
        })),
        confirm,
        idempotencyKey,
      })

      toast.success(
        confirm ? 'Reservation confirmed' : 'Draft saved',
        confirm
          ? `${vehicle.registration_plate} is held for ${renter.display_name}.`
          : 'The vehicle is not held until you confirm this contract.',
      )
      void navigate(rentalDetailPath(rental.id))
    } catch (error) {
      toast.error('Could not book this', toErrorMessage(error))
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="New rental"
        eyebrow="Operations"
        description="Pick the dates first — everything else follows from what is free."
        actions={
          <ButtonLink variant="ghost" leadingIcon={<X />} to={paths.rentals}>
            Cancel
          </ButtonLink>
        }
      />

      <ol className="flex flex-wrap gap-1.5">
        {STEPS.map((entry, index) => {
          const isCurrent = entry.key === step
          const isDone = index < stepIndex

          return (
            <li key={entry.key}>
              <button
                type="button"
                onClick={() => (index <= stepIndex ? setStep(entry.key) : undefined)}
                disabled={index > stepIndex}
                aria-current={isCurrent ? 'step' : undefined}
                className={cn(
                  'flex items-center gap-2 rounded-full border px-3 py-1.5 text-[0.75rem] transition-colors',
                  isCurrent
                    ? 'border-brand-400 bg-brand-50 text-brand-700 font-medium'
                    : isDone
                      ? 'border-line text-ink-muted hover:border-line-strong'
                      : 'border-line text-ink-subtle cursor-not-allowed',
                )}
              >
                {isDone ? (
                  <Check className="size-3" aria-hidden="true" />
                ) : (
                  <span data-numeric="">{index + 1}</span>
                )}
                {entry.label}
              </button>
            </li>
          )
        })}
      </ol>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          {step === 'period' ? (
            <Card>
              <CardHeader title="Period" description="Times are in the agency's own time zone." />
              <CardBody className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Collection" required>
                    <Input
                      type="datetime-local"
                      value={startsAtLocal}
                      onChange={(event) => setStartsAtLocal(event.target.value)}
                    />
                  </Field>
                  <Field
                    label="Return"
                    required
                    {...(periodIsValid
                      ? {}
                      : { error: 'The return must be after the collection.' })}
                  >
                    <Input
                      type="datetime-local"
                      value={endsAtLocal}
                      onChange={(event) => setEndsAtLocal(event.target.value)}
                    />
                  </Field>
                </div>

                {periodIsValid && startsAt && endsAt ? (
                  <p className="text-ink-muted text-[0.8125rem]">
                    {describeDayRounding(startsAt, endsAt)}
                  </p>
                ) : null}

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Collected from" hint="Leave blank for your usual desk.">
                    <Input
                      value={pickupLocation}
                      onChange={(event) => setPickupLocation(event.target.value)}
                      maxLength={160}
                      placeholder="Airport terminal 1"
                    />
                  </Field>
                  <Field label="Returned to">
                    <Input
                      value={returnLocation}
                      onChange={(event) => setReturnLocation(event.target.value)}
                      maxLength={160}
                      placeholder="Same as collection"
                    />
                  </Field>
                </div>
              </CardBody>
            </Card>
          ) : null}

          {step === 'vehicle' ? (
            <Card>
              <CardHeader
                title="Vehicle"
                description="Only vehicles with nothing else booked over this period."
              />
              <CardBody className="space-y-3">
                {prefillVehicleLost ? (
                  <Alert tone="caution" title="That vehicle is no longer free">
                    Somebody has booked it for this period since the board was drawn. Choose another
                    vehicle, or change the dates.
                  </Alert>
                ) : null}

                {currencyMismatch && vehicle ? (
                  <Alert tone="critical" title="This vehicle is priced in another currency">
                    {vehicle.registration_plate} is priced in {vehicle.currency}, and this agency
                    quotes in {currency}. Nothing in Pevvy converts between the two, so a contract
                    would state a different quantity of money from the fleet page. Price the vehicle
                    in {currency}, or choose another one.
                  </Alert>
                ) : null}

                <VehiclePicker
                  from={startsAt?.toISOString() ?? null}
                  to={endsAt?.toISOString() ?? null}
                  selectedId={vehicle?.vehicle_id ?? null}
                  onSelect={chooseVehicle}
                  locale={locale}
                />
              </CardBody>
            </Card>
          ) : null}

          {step === 'people' ? (
            <div className="space-y-4">
              <RentalEligibilityAdvisory people={eligibilityPeople} stage="selection" />
              <Card>
                <CardHeader
                  title="Renter"
                  description="The person or company the contract is with, and who pays."
                />
                <CardBody className="space-y-3">
                  {renter ? (
                    <SelectedPerson
                      customer={renter}
                      onClear={() => setRenter(null)}
                      compliance={compliance}
                    />
                  ) : (
                    <CustomerPicker
                      selectedIds={[]}
                      compliance={compliance}
                      onSelect={(customer) => {
                        setRenter(customer)
                        // Most of the time the renter drives. The availability
                        // query below applies that convenience only when safe.
                      }}
                    />
                  )}
                </CardBody>
              </Card>

              <Card>
                <CardHeader
                  title="Primary driver"
                  description="Who will actually be driving. Often the renter, but not always."
                />
                <CardBody className="space-y-3">
                  {primaryDriver ? (
                    <SelectedPerson
                      customer={primaryDriver}
                      onClear={() => setPrimaryDriverChoice(null)}
                      compliance={compliance}
                      showLicence
                    />
                  ) : (
                    <CustomerPicker
                      selectedIds={[]}
                      compliance={compliance}
                      showLicence
                      driverPeriod={{
                        from: startsAt?.toISOString() ?? null,
                        to: endsAt?.toISOString() ?? null,
                      }}
                      onSelect={setPrimaryDriverChoice}
                    />
                  )}
                </CardBody>
              </Card>

              <Card>
                <CardHeader
                  title="Additional drivers"
                  description="Anyone else authorised to drive under this contract."
                />
                <CardBody className="space-y-3">
                  {additionalDrivers.length > 0 ? (
                    <ul className="space-y-2">
                      {additionalDrivers.map((driver) => (
                        <li key={driver.customer_id}>
                          <SelectedPerson
                            customer={driver}
                            compliance={compliance}
                            showLicence
                            onClear={() =>
                              setAdditionalDrivers((current) =>
                                current.filter((entry) => entry.customer_id !== driver.customer_id),
                              )
                            }
                          />
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  <CustomerPicker
                    selectedIds={additionalDrivers.map((driver) => driver.customer_id)}
                    compliance={compliance}
                    showLicence
                    driverPeriod={{
                      from: startsAt?.toISOString() ?? null,
                      to: endsAt?.toISOString() ?? null,
                    }}
                    onSelect={(customer) =>
                      setAdditionalDrivers((current) =>
                        current.some((entry) => entry.customer_id === customer.customer_id) ||
                        customer.customer_id === primaryDriver?.customer_id
                          ? current
                          : [...current, customer],
                      )
                    }
                  />
                </CardBody>
              </Card>
            </div>
          ) : null}

          {step === 'pricing' ? (
            <Card>
              <CardHeader
                title="Pricing"
                description={
                  uses.baseCharge
                    ? 'This vehicle is hired on a starting charge. Everything else is a line you add.'
                    : 'The hire is priced from the rate and the days. Everything else is a line you add.'
                }
              />
              <CardBody className="space-y-4">
                {/*
                  A vehicle whose pricing could not be read is said so here,
                  on the step where the desk chose it, rather than left to
                  surface as a quote of nothing three steps later.
                */}
                {pricingProblem !== null ? (
                  <Alert tone="critical" title="This vehicle cannot be priced">
                    {pricingProblem}
                  </Alert>
                ) : null}

                {/*
                  WHAT THE VEHICLE COSTS IS SHOWN, NOT RETYPED.

                  Pricing is configured once, on the vehicle. The desk reads
                  it here and fills in only what is particular to this hire —
                  how far it is expected to go, the deposit, the tax. Rate
                  boxes appear when somebody deliberately negotiates, and the
                  figures they start from are the vehicle's own.
                */}
                <div className="border-line bg-surface-muted space-y-2 rounded-md border px-3 py-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-ink-subtle text-[0.75rem]">How this vehicle is hired</p>
                      <p className="text-ink text-[0.875rem] font-medium">
                        {PRICING_MODEL_LABELS[pricingModel]}
                      </p>
                    </div>
                    {isNegotiated ? (
                      <span className="border-caution-300 bg-caution-50 text-caution-700 rounded-full border px-2 py-0.5 text-[0.6875rem] font-medium">
                        Negotiated for this rental
                      </span>
                    ) : null}
                  </div>

                  <p className="text-ink text-[0.8125rem]">
                    {describePricing(terms, distanceUnit, (minor) =>
                      formatMoney(minor, currency, { locale: organization.locale }),
                    )}
                  </p>
                  <p className="text-ink-subtle text-[0.75rem]">
                    {PRICING_MODEL_EXPLANATIONS[pricingModel]}
                  </p>

                  {vehicle ? (
                    <dl className="text-[0.75rem]">
                      <div className="flex gap-2">
                        <dt className="text-ink-subtle">Vehicle</dt>
                        <dd className="text-ink">
                          {vehicle.make} {vehicle.model} — {vehicle.registration_plate}
                        </dd>
                      </div>
                      <div className="flex gap-2">
                        <dt className="text-ink-subtle">Rental duration</dt>
                        <dd className="text-ink" data-numeric="">
                          {days} {days === 1 ? 'day' : 'days'}
                        </dd>
                      </div>
                      {isNegotiated && vehicleTerms ? (
                        <div className="flex gap-2">
                          <dt className="text-ink-subtle">Configured on the vehicle</dt>
                          <dd className="text-ink">
                            {describePricing(vehicleTerms, distanceUnit, (minor) =>
                              formatMoney(minor, currency, { locale: organization.locale }),
                            )}
                          </dd>
                        </div>
                      ) : null}
                    </dl>
                  ) : null}

                  <div className="flex flex-wrap gap-2 pt-0.5">
                    {!isNegotiating && canNegotiate ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setIsNegotiating(true)}
                      >
                        Override pricing for this rental
                      </Button>
                    ) : null}
                    {isNegotiating && vehicle ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          loadVehiclePricing(vehicle)
                          setIsNegotiating(false)
                        }}
                      >
                        Reset to vehicle pricing
                      </Button>
                    ) : null}
                  </div>
                </div>

                {!canNegotiate && !isNegotiating ? (
                  <p className="text-ink-subtle text-[0.75rem]">
                    Rates come from the vehicle. A manager can agree a different price for one
                    rental.
                  </p>
                ) : null}

                {isNegotiating ? (
                  <div className="border-caution-200 bg-caution-50/40 space-y-3 rounded-md border border-dashed p-3">
                    <p className="text-ink text-[0.8125rem] font-medium">
                      Negotiated pricing for this rental
                    </p>
                    <p className="text-ink-subtle text-[0.75rem]">
                      Only this contract is changed. The vehicle keeps the rates it is configured
                      with, and the next booking starts from those again.
                    </p>
                    <div className="grid gap-4 sm:grid-cols-3">
                      {uses.dailyRate ? (
                        <Field
                          label="Daily rate"
                          hint="Charged for every day of the hire."
                          required
                        >
                          <Input
                            value={dailyRate}
                            inputMode="decimal"
                            onChange={(event) => setDailyRate(event.target.value)}
                          />
                        </Field>
                      ) : null}

                      {uses.baseCharge ? (
                        <Field
                          label="Starting charge"
                          hint="Charged once, however many days the hire runs."
                          required
                        >
                          <Input
                            value={baseCharge}
                            inputMode="decimal"
                            onChange={(event) => setBaseCharge(event.target.value)}
                          />
                        </Field>
                      ) : null}

                      {uses.distanceRate ? (
                        <Field
                          label={
                            uses.includedDistance ? 'Rate beyond the allowance' : 'Distance rate'
                          }
                          hint={`Per ${distanceUnit}.`}
                          required
                        >
                          <Input
                            value={distanceRate}
                            inputMode="decimal"
                            onChange={(event) => setDistanceRate(event.target.value)}
                          />
                        </Field>
                      ) : null}

                      {uses.includedDistance ? (
                        <Field
                          label={
                            pricingModel === 'daily_included'
                              ? `Included each day (${distanceUnit})`
                              : `Included in the hire (${distanceUnit})`
                          }
                          hint={
                            pricingModel === 'daily_included' && days > 0
                              ? `${includedDistanceUnits * days} ${distanceUnit} over ${days} ${days === 1 ? 'day' : 'days'}.`
                              : 'One allowance for the whole hire.'
                          }
                        >
                          <Input
                            value={includedDistance}
                            inputMode="numeric"
                            onChange={(event) => setIncludedDistance(event.target.value)}
                          />
                        </Field>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                <div className="grid gap-4 sm:grid-cols-3">
                  {uses.distanceRate ? (
                    <Field
                      label={`Estimated distance (${distanceUnit})`}
                      hint={
                        needsEstimate
                          ? 'Billed with the hire, then reconciled against the odometer when the vehicle comes back.'
                          : 'Shows the customer a likely figure. Distance is charged from the odometer at return.'
                      }
                      required={needsEstimate}
                      error={
                        estimateMissing
                          ? 'This hire bills the estimate up front, so it needs one. Enter 0 if none is expected.'
                          : undefined
                      }
                    >
                      <Input
                        value={estimatedDistance}
                        inputMode="numeric"
                        placeholder={needsEstimate ? '0' : 'Unknown'}
                        onChange={(event) => setEstimatedDistance(event.target.value)}
                      />
                    </Field>
                  ) : null}
                  <Field label="Security deposit" hint={depositPolicyHint}>
                    <Input
                      value={formatMoney(depositMinor, currency, { locale })}
                      readOnly
                      aria-readonly="true"
                    />
                  </Field>
                  <TaxSelectionControl
                    selectedTaxIds={baseTaxIds}
                    onChange={setBaseTaxIds}
                    label="Base rental taxes"
                    hint="Taxes applied to the vehicle hire."
                  />
                </div>

                {(optionalProductsQuery.data ?? []).length > 0 ? (
                  <section
                    aria-labelledby="optional-products-title"
                    className="border-line space-y-3 rounded-md border p-3"
                  >
                    <div>
                      <h3 id="optional-products-title" className="text-ink text-sm font-semibold">
                        Optional Products
                      </h3>
                      <p className="text-ink-subtle text-xs">
                        Select any products for this rental. Nothing is selected by default.
                      </p>
                    </div>
                    {optionalProductsQuery.isError ? (
                      <Alert tone="critical">
                        Could not load products. Refresh before continuing.
                      </Alert>
                    ) : null}
                    {(optionalProductsQuery.data ?? []).map((product) => {
                      const selected = selectedProducts[product.id] !== undefined
                      const count =
                        product.pricing_basis === 'per_day'
                          ? days
                          : product.pricing_basis === 'per_unit'
                            ? (selectedProducts[product.id] ?? 1)
                            : 1
                      const amount = product.unit_price_minor * count
                      return (
                        <label
                          key={product.id}
                          className="border-line flex flex-wrap items-center gap-3 rounded-md border p-3"
                        >
                          <input
                            type="checkbox"
                            checked={selected}
                            disabled={
                              product.currency !== currency ||
                              product.tax_ids.length !== product.tax_version_ids.length
                            }
                            onChange={() =>
                              setSelectedProducts((current) => {
                                const next = { ...current }
                                if (selected) delete next[product.id]
                                else next[product.id] = 1
                                return next
                              })
                            }
                            className="accent-brand-600 size-4"
                          />
                          <OptionalProductIcon
                            kind={
                              product.lifecycle_class === 'full_duration_protection'
                                ? 'insurance'
                                : product.charge_kind
                            }
                            aria-hidden="true"
                            className="text-brand-700 size-4 shrink-0"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="text-ink block text-sm font-medium">
                              {product.name}
                            </span>
                            <span className="text-ink-subtle block text-xs">
                              {formatMoney(product.unit_price_minor, currency, { locale })}{' '}
                              {OPTIONAL_PRODUCT_BASIS_LABELS[product.pricing_basis]}
                              {' · '}
                              {product.tax_names.length ? product.tax_names.join(', ') : 'No tax'}
                              {product.lifecycle_class === 'full_duration_protection'
                                ? ' · Full rental protection'
                                : ''}
                              {product.currency !== currency
                                ? ` · Unavailable: product is priced in ${product.currency}`
                                : ''}
                            </span>
                          </span>
                          {selected && product.pricing_basis === 'per_unit' ? (
                            <Field label={`${product.name} quantity`}>
                              <Input
                                type="number"
                                min={1}
                                max={1000}
                                step={1}
                                value={selectedProducts[product.id]}
                                onChange={(event) =>
                                  setSelectedProducts((current) => ({
                                    ...current,
                                    [product.id]: Math.max(
                                      1,
                                      Math.min(1000, Number(event.target.value) || 1),
                                    ),
                                  }))
                                }
                                className="w-24"
                              />
                            </Field>
                          ) : null}
                          {selected ? (
                            <span data-numeric="" className="text-ink text-sm font-medium">
                              {formatMoney(amount, currency, { locale })}
                            </span>
                          ) : null}
                        </label>
                      )
                    })}
                  </section>
                ) : optionalProductsQuery.isLoading ? (
                  <p className="text-ink-subtle text-sm">Loading Optional Products…</p>
                ) : null}

                {(optionalProductsQuery.data ?? []).length > 0 ? (
                  <details className="group">
                    <summary className="text-brand-700 focus-visible:ring-brand-500 cursor-pointer list-none text-sm font-medium focus-visible:ring-2">
                      + Add custom charge
                    </summary>
                    <div className="mt-3">
                      <AddChargeForm
                        currency={currency}
                        onAdd={(line) => setExtraLines((current) => [...current, line])}
                      />
                    </div>
                  </details>
                ) : (
                  <AddChargeForm
                    currency={currency}
                    onAdd={(line) => setExtraLines((current) => [...current, line])}
                  />
                )}

                <Field label="Notes" hint="Anything the desk should know. Printed on the contract.">
                  <Textarea
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    rows={3}
                    maxLength={4000}
                  />
                </Field>
              </CardBody>
            </Card>
          ) : null}

          {step === 'review' ? (
            <div className="space-y-4">
              <RentalEligibilityAdvisory people={eligibilityPeople} stage="review" />
              <Card>
                <CardHeader title="Review" description="Everything this contract will say." />
                <CardBody className="space-y-4">
                  <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                    <Detail label="Collection">
                      {startsAt ? formatDateTime(startsAt, { locale, timeZone: zone }) : '—'}
                    </Detail>
                    <Detail label="Return">
                      {endsAt ? formatDateTime(endsAt, { locale, timeZone: zone }) : '—'}
                    </Detail>
                    <Detail label="Vehicle">
                      {vehicle
                        ? `${vehicle.make} ${vehicle.model} · ${vehicle.registration_plate}`
                        : '—'}
                    </Detail>
                    <Detail label="Days charged">{days}</Detail>
                    {/*
                    The model, on the last screen before somebody commits.
                    Which of the five was agreed decides what the customer
                    owes at return as much as the figures do, and it was the
                    one thing the review never said.
                  */}
                    <Detail label="How it is priced">
                      <span className="block">{PRICING_MODEL_LABELS[pricingModel]}</span>
                      <span className="text-ink-subtle block text-[0.75rem]">
                        {describePricing(terms, distanceUnit, (minor) =>
                          formatMoney(minor, currency, { locale }),
                        )}
                        {isNegotiated ? ' — negotiated for this rental' : ''}
                      </span>
                    </Detail>
                    {uses.distanceRate ? (
                      <Detail label={`Estimated distance (${distanceUnit})`}>
                        {estimatedDistanceUnits === null ? (
                          'Not given'
                        ) : (
                          <>
                            <span data-numeric="">{estimatedDistanceUnits}</span>
                            <span className="text-ink-subtle block text-[0.75rem]">
                              {needsEstimate
                                ? 'Billed with this contract, then reconciled at return.'
                                : 'Charged from the odometer when the vehicle comes back.'}
                            </span>
                          </>
                        )}
                      </Detail>
                    ) : null}
                    <Detail label="Renter">{renter?.display_name ?? '—'}</Detail>
                    <Detail label="Primary driver">{primaryDriver?.display_name ?? '—'}</Detail>
                    {additionalDrivers.length > 0 ? (
                      <Detail label="Also driving">
                        {additionalDrivers.map((driver) => driver.display_name).join(', ')}
                      </Detail>
                    ) : null}
                  </dl>

                  {conflicts.length > 0 ? (
                    <Alert tone="critical" title="This vehicle is committed elsewhere">
                      {conflicts.map((conflict) => (
                        <p key={conflict.rental_id}>
                          {conflict.reference} holds it from{' '}
                          {formatDateTime(new Date(conflict.starts_at), { locale, timeZone: zone })}{' '}
                          to{' '}
                          {formatDateTime(new Date(conflict.ends_at), { locale, timeZone: zone })}.
                        </p>
                      ))}
                    </Alert>
                  ) : null}

                  {pricingProblem !== null ? (
                    <Alert tone="critical" title="This vehicle cannot be priced">
                      {pricingProblem}
                    </Alert>
                  ) : null}

                  {estimateMissing ? (
                    <Alert tone="critical" title="This hire needs an estimated distance">
                      A hire priced on a daily rate plus distance bills the estimate with the
                      contract. Go back to Pricing and enter one — zero is a valid answer where no
                      distance is expected.
                    </Alert>
                  ) : null}

                  <Alert tone="info" title="Confirming holds the vehicle">
                    A draft reserves nothing. The moment you confirm, this vehicle is held for these
                    dates and cannot be booked by anyone else.
                  </Alert>
                </CardBody>
              </Card>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              variant="ghost"
              leadingIcon={<ArrowLeft />}
              onClick={goBack}
              disabled={stepIndex === 0}
            >
              Back
            </Button>

            {step === 'review' ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  onClick={() => void submit(false)}
                  disabled={pricingProblem !== null}
                  isLoading={createRental.isPending}
                >
                  Save as draft
                </Button>
                <Button
                  variant="primary"
                  leadingIcon={<Check />}
                  disabled={estimateMissing || pricingProblem !== null}
                  onClick={() => void submit(true)}
                  isLoading={createRental.isPending}
                >
                  Confirm reservation
                </Button>
              </div>
            ) : (
              <Button
                variant="primary"
                trailingIcon={<ArrowRight />}
                onClick={goNext}
                disabled={
                  (step === 'period' && !canLeavePeriod) ||
                  (step === 'vehicle' && !canLeaveVehicle) ||
                  (step === 'people' && !canLeavePeople) ||
                  (step === 'pricing' && !canLeavePricing)
                }
              >
                Continue
              </Button>
            )}
          </div>
        </div>

        <aside className="space-y-4">
          <Card>
            <CardHeader title="Quote" />
            <CardBody>
              {days > 0 ? (
                <>
                  <QuoteSummary
                    quote={quote}
                    locale={locale}
                    depositMinor={depositMinor}
                    taxLabel={taxDisplayLabel || null}
                    onRemoveLine={(index) =>
                      setExtraLines((current) =>
                        current.filter((_, position) => position !== index - 1),
                      )
                    }
                    // The hire itself is derived from the period and the rate;
                    // removing it by hand would leave a contract that charges for
                    // extras and nothing for the car.
                    isRemovable={(index) => index > 0}
                  />

                  {/*
                  Below the total, deliberately. The distance charge is not
                  part of the total and must not look like it is: for a
                  usage-based hire the total above is what is owed TODAY, and
                  this is what the odometer will add.
                */}
                  <div className="mt-3">
                    <DistanceSummary
                      position={distance}
                      locale={locale}
                      currency={currency}
                      showCaveat
                    />
                  </div>
                </>
              ) : (
                <p className="text-ink-subtle text-[0.8125rem]">
                  Set the period and the rate to see what this contract comes to.
                </p>
              )}
            </CardBody>
          </Card>

          {vehicle ? (
            <Card>
              <CardHeader title="Chosen vehicle" />
              <CardBody className="space-y-1">
                <p className="text-ink text-[0.875rem] font-medium">
                  {vehicle.make} {vehicle.model}
                </p>
                <p className="identifier text-ink-subtle text-[0.75rem]">
                  {vehicle.registration_plate}
                </p>
                <p className="text-ink-muted text-[0.75rem]">
                  {/* `vehicleTerms` is null when the row could not be priced, so
                      the card says so rather than rendering a confident nought. */}
                  {vehicleTerms === null
                    ? 'Pricing unavailable'
                    : describePricing(vehicleTerms, distanceUnit, (minor) =>
                        formatMoney(minor, vehicle.currency, { locale }),
                      )}
                </p>
              </CardBody>
            </Card>
          ) : null}

          {primaryDriver ? (
            <Card>
              <CardHeader title="Driving" />
              <CardBody className="space-y-2">
                <p className="text-ink text-[0.875rem] font-medium">{primaryDriver.display_name}</p>
                <DriverLicenceBadge customer={primaryDriver} compliance={compliance} />
                {!primaryDriver.has_driver_license ? (
                  <p className="text-ink-muted flex items-start gap-1.5 text-[0.75rem]">
                    <TriangleAlert
                      className="text-caution-600 mt-0.5 size-3 shrink-0"
                      aria-hidden="true"
                    />
                    You can still book this, but record a licence before handing over the keys.
                  </p>
                ) : null}
              </CardBody>
            </Card>
          ) : null}
        </aside>
      </div>

      <ConfirmDialog
        open={vehicleAwaitingConfirmation !== null}
        onOpenChange={(open) => {
          if (!open) setVehicleAwaitingConfirmation(null)
        }}
        title="Change vehicle and discard the negotiated pricing?"
        description={
          vehicleAwaitingConfirmation
            ? `This contract is priced on terms agreed for ${vehicle?.registration_plate ?? 'the current vehicle'}. Choosing ${vehicleAwaitingConfirmation.registration_plate} replaces them with that vehicle's own rates.`
            : undefined
        }
        confirmLabel="Change vehicle"
        tone="danger"
        onConfirm={() => {
          if (vehicleAwaitingConfirmation) setVehicle(vehicleAwaitingConfirmation)
          setVehicleAwaitingConfirmation(null)
        }}
      />
    </div>
  )
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-ink-subtle text-[0.75rem]">{label}</dt>
      <dd className="text-ink mt-0.5 text-[0.8125rem]">{children}</dd>
    </div>
  )
}

function SelectedPerson({
  customer,
  onClear,
  compliance,
  showLicence = false,
}: {
  customer: CustomerDirectoryEntry
  onClear: () => void
  compliance: ReturnType<typeof useComplianceOptions>
  showLicence?: boolean
}) {
  return (
    <div className="border-line flex items-center gap-3 rounded-md border px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-ink truncate text-[0.8125rem] font-medium">{customer.display_name}</p>
        <p className="text-ink-subtle truncate text-[0.75rem]">
          {[customer.city, customer.country_code].filter(Boolean).join(', ') ||
            'No address on file'}
        </p>
      </div>
      {showLicence ? <DriverLicenceBadge customer={customer} compliance={compliance} /> : null}
      <Button variant="ghost" size="sm" onClick={onClear} aria-label="Choose someone else">
        <X className="size-3.5" aria-hidden="true" />
      </Button>
    </div>
  )
}
