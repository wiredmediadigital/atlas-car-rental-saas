import { BatteryMedium, Fuel, Gauge } from 'lucide-react'
import { Fragment, useEffect, useRef, useState } from 'react'

import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  Select,
  Textarea,
  useToast,
} from '@/components/ui'
import { energyLabel, isBatteryPowered } from '@/features/vehicles/energy'
import {
  describeReadingSource,
  hasReading,
  type VehicleReadings,
} from '@/features/vehicles/readings'
import { fromDateTimeLocalValue, toDateTimeLocalValue } from '@/lib/datetime/timezone'
import { formatMoney, parseMoneyToMinor } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'
import type { FuelType } from '@/types/database'

import {
  useCheckInRental,
  useCheckOutRental,
  useDistanceReconciliation,
  useEarlyHandoverPreview,
} from '../queries'
import {
  CHECKOUT_PROTECTION_DECISIONS,
  CHECKOUT_PROTECTION_DECISION_LABELS,
  checkoutProtectionRefusal,
  describeProtectionClassification,
  describeProtectionDecision,
  isCheckoutProtectionDecision,
  type AgreedProtection,
  type CheckoutProtectionDecision,
  type ProtectionCatalogueState,
  type ProtectionPackage,
} from '../protection-decision'
import { formatTaxRatePpm } from '@/features/taxes/precision'
import { handoverSchema } from '../schemas'

import { ReadingsReference, type ReadingsReferenceEntry } from './ReadingsReference'
import { ReturnReconciliation } from './ReturnReconciliation'

/**
 * How far past the browser clock an early-handover time may still be sent.
 *
 * `rental_early_handover_preview` refuses a handover later than its own
 * `clock_timestamp()`. The input carries minutes, never seconds, so "now" as the
 * desk can express it is the current minute — up to 59 seconds behind the real
 * instant and never ahead of it. A minute of slack keeps that boundary
 * selectable and absorbs the small disagreement between a browser clock and the
 * database clock, while still refusing a date plainly typed into the future.
 */
const EARLY_HANDOVER_FUTURE_TOLERANCE_MS = 60_000

/** How often the open dialog re-reads the clock, so waiting makes a time valid. */
const CLOCK_TICK_MS = 15_000

/**
 * R4.1-01. The amendment the owner could not complete was dated weeks ahead: the
 * rental was due in January, an earlier handover was wanted, and every time
 * before January is still in the future when it is December. Nothing on this
 * screen said so. The preview went to the server, the server refused it on
 * exactly this rule, and the refusal came back as a sentence about highlighted
 * fields with no field highlighted.
 */
const FUTURE_HANDOVER_MESSAGE =
  'An early handover records a vehicle that has already gone out, so this time cannot be in the future. Choose when the vehicle was actually handed over.'

export interface HandoverDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  rentalId: string
  phase: 'pickup' | 'return'
  timeZone: string
  distanceUnit: 'km' | 'mi'
  /** The last known reading, so the desk can see what it is starting from. */
  currentOdometer: number | null
  /**
   * The vehicle's fuel type, for the percentage field's label only.
   *
   * Optional, and absent reads "Fuel" -- the wording every caller had before
   * this prop existed. Nothing is stored from it and nothing branches on it
   * but one word.
   */
  fuelType?: FuelType | null
  /**
   * The last readings actually recorded against the vehicle.
   *
   * REFERENCE ONLY. Nothing here is ever submitted on its own: the desk either
   * types the reading it has just taken, or copies these across deliberately
   * and can then edit what was copied. See `features/vehicles/readings.ts` for
   * which source is authoritative and why a previous rental's PICKUP
   * percentage is not one.
   */
  readings?: VehicleReadings | null
  /** True while those readings are still being fetched. */
  readingsPending?: boolean
  /** True when they could not be read at all, so the desk is told to look. */
  readingsUnavailable?: boolean
  /** The vehicle this dialog opened against, so a change underneath is noticed. */
  vehicleId?: string | null
  /**
   * Return phase: the readings actually taken when the customer collected the
   * vehicle. This is the contractual baseline and is never replaced by a later
   * reading taken by anybody else.
   */
  checkoutOdometer?: number | null
  checkoutEnergyPercent?: number | null
  checkoutRecordedAt?: string | null
  /** For the money the return settles. The agency's, not the browser's. */
  locale: string
  currency: string
  startsAt: string
  currentDailyRateMinor: number
  /**
   * The protection packages this rental can be offered, in its own currency.
   *
   * Passed in rather than fetched. Everything else this dialog needs about the
   * rental arrives the same way, and a catalogue read of its own would make the
   * hand-over wait on a second request at the one moment somebody is standing
   * at the desk.
   */
  protectionPackages?: readonly ProtectionPackage[]
  /**
   * The protection this rental already agreed, read from its own snapshot.
   *
   * When this is present there is nothing to decide here: the decision was
   * made when the package was bought, under Optional products. Checkout shows
   * what was agreed and records that somebody went through it. The figures are
   * the rental's own, not the catalogue's, so a package whose price or excess
   * changed afterwards still reads back as it was agreed.
   */
  agreedProtection?: AgreedProtection | null
  /**
   * Whether the protection catalogue has been read at all.
   *
   * A list that has not loaded looks exactly like an empty one, and the only
   * answer left would be "not offered" -- written permanently, on a rental
   * where protection may well have been on offer.
   */
  protectionCatalogueState?: ProtectionCatalogueState
  /**
   * What the rental already records, so an unchanged answer is not written
   * again. Re-stamping the same decision moves the rentals row, and that row is
   * inside the early-handover quote fingerprint.
   */
  currentProtectionDecision?: string | null
}

/**
 * Recording a hand-over or a return.
 *
 * The same three facts are captured either way — when, how far, how much fuel —
 * so this is one dialog with two labels rather than two nearly identical ones
 * that drift apart.
 *
 * The odometer is required. It is what every distance, fuel and damage question
 * is later answered from, and "we will fill it in afterwards" never happens.
 */
export function HandoverDialog({
  open,
  onOpenChange,
  rentalId,
  phase,
  timeZone,
  distanceUnit,
  currentOdometer,
  fuelType = null,
  readings = null,
  readingsPending = false,
  readingsUnavailable = false,
  vehicleId = null,
  checkoutOdometer = null,
  checkoutEnergyPercent = null,
  checkoutRecordedAt = null,
  locale,
  currency,
  startsAt,
  currentDailyRateMinor,
  protectionPackages = [],
  agreedProtection = null,
  protectionCatalogueState = 'ready',
  currentProtectionDecision = null,
}: HandoverDialogProps) {
  const toast = useToast()
  const checkOut = useCheckOutRental(rentalId)
  const checkIn = useCheckInRental(rentalId)
  const mutation = phase === 'pickup' ? checkOut : checkIn

  /*
   * BOTH READING BOXES START EMPTY, AND THAT IS THE POINT.
   *
   * The odometer used to open pre-filled with the last reading on file, which
   * meant the quickest way through this dialog was to confirm a number nobody
   * had looked at -- recording last week's mileage as today's handover, or the
   * collection reading as the return. A historical reading reaches these boxes
   * only when somebody presses "Use last recorded readings", and can then be
   * edited before it is saved.
   */
  const [odometer, setOdometer] = useState('')
  const [fuelPercent, setFuelPercent] = useState('')
  /** Set when copying the last readings would discard something already typed. */
  const [copyConflict, setCopyConflict] = useState(false)
  const [vehicleChanged, setVehicleChanged] = useState(false)
  const openedVehicleId = useRef<string | null | undefined>(undefined)
  const [notes, setNotes] = useState('')
  const [at, setAt] = useState(() => toDateTimeLocalValue(new Date(), timeZone))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [repriceEarlyHandover, setRepriceEarlyHandover] = useState<boolean | null>(null)
  const [dailyRateInput, setDailyRateInput] = useState('')
  const [issueAgreement, setIssueAgreement] = useState(false)
  const [acceptedQuoteToken, setAcceptedQuoteToken] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  /*
   * THE PROTECTION DECISION STARTS UNANSWERED, AND THAT IS THE POINT.
   *
   * `null` is not a decline. Nothing here is preselected, nothing is inferred
   * from inaction, and the hand-over does not proceed until somebody has said
   * which of the three it is. The alternative -- a checkbox -- cannot express
   * "not offered" at all and turns every unticked box into a silent decline,
   * which is how a rental nobody discussed protection on ended up printing
   * "declined" on a quote read aloud to a customer.
   */
  const [protectionDecision, setProtectionDecision] = useState<CheckoutProtectionDecision | null>(
    null,
  )
  /*
   * The staff acknowledgement, when protection was bought. Deliberately a
   * separate piece of state from the decision: they answer different
   * questions, by different people, about different things. One says what the
   * customer chose; the other says a member of staff went through the result
   * with them.
   */
  const [protectionAcknowledged, setProtectionAcknowledged] = useState(false)

  /*
   * Time passes while the dialog is open. A handover minute chosen a moment too
   * early becomes legitimate once the clock reaches it, so the refusal has to be
   * able to lift itself rather than making the desk close and reopen.
   */
  useEffect(() => {
    if (!open || phase !== 'pickup') return
    const timer = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS)
    return () => clearInterval(timer)
  }, [open, phase])

  /*
   * The vehicle can move under an open dialog -- another desk swaps it, or the
   * rental is substituted. Readings, the odometer floor and any accepted
   * early-handover quote all describe the vehicle this was opened against, so
   * the change is said out loud and the quote stops counting as accepted.
   */
  useEffect(() => {
    if (!open) {
      /*
       * Only the ref is cleared here. `changeOpen` already resets
       * `vehicleChanged` on the way out, and setting it a second time from an
       * effect is both redundant and a cascading render the compiler refuses.
       */
      openedVehicleId.current = undefined
      return
    }
    if (openedVehicleId.current === undefined) {
      openedVehicleId.current = vehicleId ?? null
      return
    }
    if ((vehicleId ?? null) !== openedVehicleId.current) {
      setVehicleChanged(true)
      setAcceptedQuoteToken(null)
    }
  }, [open, vehicleId])

  const changeOpen = (nextOpen: boolean) => {
    if (!nextOpen) {
      setCopyConflict(false)
      setVehicleChanged(false)
      setRepriceEarlyHandover(null)
      setDailyRateInput('')
      setIssueAgreement(false)
      setAcceptedQuoteToken(null)
      setProtectionDecision(null)
      setProtectionAcknowledged(false)
      setErrors({})
    }
    onOpenChange(nextOpen)
  }

  /** A refusal stops being true the moment the thing it was about is edited. */
  const clearFieldError = (field: string) => {
    setErrors((previous) => {
      if (!(field in previous)) return previous
      const next = { ...previous }
      delete next[field]
      return next
    })
  }

  /*
   * The financial consequence of the reading as it is typed.
   *
   * Only a whole number is asked about: a half-typed "5" on the way to
   * "54570" is a reading, arithmetically, and showing the desk what a
   * 5-kilometre return would cost is noise. Anything that is not a plain
   * number asks nothing at all.
   */
  const parsedOdometer = handoverSchema.shape.odometer.safeParse(odometer)
  const odometerNumber = parsedOdometer.success ? parsedOdometer.data : null
  const proposedOdometer = phase === 'return' ? odometerNumber : null
  const reconciliation = useDistanceReconciliation(
    phase === 'return' ? rentalId : undefined,
    proposedOdometer,
  )
  const handoverInstant = phase === 'pickup' ? fromDateTimeLocalValue(at, timeZone) : null
  const isEarlyHandover = Boolean(
    handoverInstant && handoverInstant.getTime() < Date.parse(startsAt),
  )
  const earlyHandoverInFuture = Boolean(
    isEarlyHandover &&
    handoverInstant &&
    handoverInstant.getTime() > now + EARLY_HANDOVER_FUTURE_TOLERANCE_MS,
  )
  const fuelNumber = /^\d+$/.test(fuelPercent.trim()) ? Number(fuelPercent.trim()) : null

  const energyWord = energyLabel(fuelType)
  const EnergyIcon = isBatteryPowered(fuelType) ? BatteryMedium : Fuel

  /*
   * The reading the server will measure this one against.
   *
   * At hand-over that is the vehicle's own recorded mileage, which
   * `rental_check_out` refuses to go below. At return it is the reading taken
   * when the customer collected the vehicle, which `rental_check_in` refuses to
   * go below -- NOT a later maintenance or inspection reading, which would
   * silently move the contractual baseline.
   */
  const baselineOdometer = phase === 'return' ? (checkoutOdometer ?? currentOdometer) : null
  const previousOdometer =
    phase === 'pickup' ? (readings?.odometer.value ?? currentOdometer) : baselineOdometer
  const odometerBelowPrevious =
    odometerNumber !== null && previousOdometer !== null && odometerNumber < previousOdometer
  const odometerBelowMessage =
    previousOdometer === null
      ? null
      : phase === 'pickup'
        ? `This is below the vehicle's last recorded mileage of ${previousOdometer.toLocaleString(locale)} ${distanceUnit}. Check the reading, or correct the vehicle's odometer first.`
        : `A return reading cannot be below the ${previousOdometer.toLocaleString(locale)} ${distanceUnit} recorded when the vehicle was handed over.`

  /*
   * A percentage can legitimately go up or down between handovers -- a tank is
   * filled, a battery is charged, a car is driven. Nothing here compares it
   * against the previous reading; only the shape of what was typed is checked.
   */
  const fuelTrimmed = fuelPercent.trim()
  const fuelShapeInvalid =
    fuelTrimmed !== '' && (!/^\d+$/.test(fuelTrimmed) || Number(fuelTrimmed) > 100)

  const referenceOdometer: ReadingsReferenceEntry = {
    value: readings?.odometer.value ?? null,
    recordedAt: readings?.odometer.recordedAt ?? null,
    sourceLabel: describeReadingSource(readings?.odometer.source ?? null),
  }
  const referenceEnergy: ReadingsReferenceEntry = {
    value: readings?.energyPercent.value ?? null,
    recordedAt: readings?.energyPercent.recordedAt ?? null,
    sourceLabel: describeReadingSource(readings?.energyPercent.source ?? null),
  }
  const checkoutReferenceOdometer: ReadingsReferenceEntry = {
    value: baselineOdometer,
    recordedAt: checkoutRecordedAt,
    sourceLabel: null,
  }
  const checkoutReferenceEnergy: ReadingsReferenceEntry = {
    value: checkoutEnergyPercent,
    recordedAt: checkoutRecordedAt,
    sourceLabel: null,
  }
  /*
   * At return the latest readings are shown only when they say something the
   * check-out baseline does not. Printing the same two numbers twice invites
   * somebody to treat the later one as the baseline, which it is not.
   */
  const latestDiffersFromCheckout =
    (referenceOdometer.value !== null && referenceOdometer.value !== baselineOdometer) ||
    (referenceEnergy.value !== null && referenceEnergy.value !== checkoutEnergyPercent)

  /*
   * Copying is offered where there is something to copy, and only at
   * hand-over: a return reading is read off the vehicle that has just come
   * back, and a button that fills it in from history would be a way of not
   * looking.
   */
  const canCopyReadings =
    phase === 'pickup' &&
    Boolean(readings) &&
    (hasReading(readings?.odometer) || hasReading(readings?.energyPercent))

  /** Only the readings that exist. An absent one is left for somebody to take. */
  const copyableReadings = (): { odometer?: string; fuelPercent?: string } => {
    const next: { odometer?: string; fuelPercent?: string } = {}
    if (readings && hasReading(readings.odometer)) next.odometer = String(readings.odometer.value)
    if (readings && hasReading(readings.energyPercent)) {
      next.fuelPercent = String(readings.energyPercent.value)
    }
    return next
  }

  const copyWouldOverwrite = (): boolean => {
    const next = copyableReadings()
    if (next.odometer !== undefined && odometer.trim() !== '' && odometer !== next.odometer) {
      return true
    }
    if (
      next.fuelPercent !== undefined &&
      fuelPercent.trim() !== '' &&
      fuelPercent !== next.fuelPercent
    ) {
      return true
    }
    return false
  }

  const applyLastRecorded = () => {
    const next = copyableReadings()
    if (next.odometer !== undefined) {
      setOdometer(next.odometer)
      clearFieldError('odometer')
    }
    if (next.fuelPercent !== undefined) {
      setFuelPercent(next.fuelPercent)
      clearFieldError('fuelPercent')
    }
    /*
     * Copied readings are readings. They go into the early-handover quote the
     * same way typed ones do, so an accepted quote built on the old numbers
     * stops being accepted exactly as it would if somebody had typed them.
     */
    setAcceptedQuoteToken(null)
    setCopyConflict(false)
  }

  const requestLastRecorded = () => {
    if (copyWouldOverwrite()) {
      setCopyConflict(true)
      return
    }
    applyLastRecorded()
  }
  const parsedDailyRate = parseMoneyToMinor(dailyRateInput, currency)
  const acceptedDailyRateMinor =
    repriceEarlyHandover === true &&
    parsedDailyRate !== null &&
    Number.isSafeInteger(parsedDailyRate) &&
    parsedDailyRate >= 0
      ? parsedDailyRate
      : null
  const quoteInputKey = JSON.stringify([
    rentalId,
    handoverInstant?.toISOString() ?? null,
    repriceEarlyHandover,
    acceptedDailyRateMinor,
    odometer,
    odometerNumber,
    fuelPercent,
    fuelNumber,
    notes || null,
    issueAgreement,
    /*
     * The protection decision is part of what was quoted.
     *
     * A quote accepted while the customer had declined cover must not be
     * confirmed after somebody switches the answer to accepted: the revised
     * total on screen would no longer be the total being agreed to. Changing
     * the decision withdraws the acceptance exactly as changing a reading does.
     */
    protectionDecision,
    protectionAcknowledged,
  ])
  const earlyPreview = useEarlyHandoverPreview({
    rentalId,
    at: isEarlyHandover && handoverInstant ? handoverInstant.toISOString() : null,
    reprice: repriceEarlyHandover ?? false,
    baseDailyRateMinor: acceptedDailyRateMinor,
    odometer: odometerNumber,
    fuelPercent: fuelNumber,
    notes: notes || null,
    issueAgreement,
    enabled:
      open &&
      isEarlyHandover &&
      !earlyHandoverInFuture &&
      repriceEarlyHandover !== null &&
      (repriceEarlyHandover === false || acceptedDailyRateMinor !== null),
  })
  /*
   * A refused preview is not a preview. Whatever quote was on screen before it
   * failed describes inputs the server has just rejected, so it stops being
   * shown, stops counting as accepted, and cannot be handed over against.
   */
  const previewRefused = earlyPreview.isError
  const previewQuote = previewRefused ? undefined : earlyPreview.data

  const quoteAcceptanceToken = `${quoteInputKey}|${previewQuote?.quote_id ?? ''}`

  /*
   * Protection is a hand-over question. A return records what came back; it
   * does not sell cover, and offering the control there would invite somebody
   * to answer it twice.
   */
  const asksProtection = phase === 'pickup'
  const protectionRefusal = asksProtection
    ? checkoutProtectionRefusal({
        agreed: agreedProtection,
        acknowledged: protectionAcknowledged,
        decision: protectionDecision,
        catalogueState: protectionCatalogueState,
      })
    : null

  const changeProtectionDecision = (value: string) => {
    setProtectionDecision(isCheckoutProtectionDecision(value) ? value : null)
    clearFieldError('protection')
  }

  const submit = async () => {
    const parsed = handoverSchema.safeParse({ odometer, fuelPercent, notes, at })

    if (!parsed.success) {
      const next: Record<string, string> = {}
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'odometer')
        next[key] ??= issue.message
      }
      setErrors(next)
      return
    }

    const instant = fromDateTimeLocalValue(parsed.data.at, timeZone)
    if (!instant) {
      setErrors({ at: 'Choose a valid date and time.' })
      return
    }

    /*
     * The same refusals the database makes, said before the round trip. They
     * are not a replacement for it: `rental_check_out` and `rental_check_in`
     * still enforce both, inside the transaction that records the handover.
     */
    if (previousOdometer !== null && parsed.data.odometer < previousOdometer) {
      setErrors({ odometer: odometerBelowMessage! })
      return
    }
    /*
     * The decision is refused here as well as on the button, because a button
     * can be bypassed by a keyboard and because this is the last point before
     * the vehicle leaves. The database refuses it again on the status change
     * itself, which is the refusal that actually binds.
     */
    if (protectionRefusal !== null) {
      setErrors({ protection: protectionRefusal })
      return
    }
    if (vehicleChanged) {
      setErrors({
        at: 'The vehicle on this rental changed while this was open. Close and reopen it.',
      })
      return
    }

    try {
      let quoteId: string | undefined
      if (phase === 'pickup' && instant.getTime() < Date.parse(startsAt)) {
        if (instant.getTime() > Date.now() + EARLY_HANDOVER_FUTURE_TOLERANCE_MS) {
          setErrors({ at: FUTURE_HANDOVER_MESSAGE })
          return
        }
        const preview = previewQuote
        if (
          earlyPreview.isFetching ||
          acceptedQuoteToken !== quoteAcceptanceToken ||
          !preview?.quote_id
        ) {
          setErrors({
            at: 'The early-handover amendment could not be confirmed. Review the schedule and pricing preview.',
          })
          return
        }
        quoteId = preview.quote_id
      }
      await mutation.mutateAsync({
        odometer: parsed.data.odometer,
        fuelPercent: parsed.data.fuelPercent,
        notes: parsed.data.notes,
        at: instant.toISOString(),
        ...(quoteId ? { quoteId } : {}),
        /*
         * Both hand-over routes carry the decision. `rental_early_handover_confirm`
         * reaches `rental_check_out` itself, so the guard covers it either way --
         * but the desk still has to be asked on that route, or an early handover
         * would be the one way out of the building without an answer.
         */
        ...(asksProtection && (protectionDecision !== null || agreedProtection !== null)
          ? {
              protection: {
                decision: protectionDecision,
                /*
                 * A decline carries what was offered, but only when that is one
                 * thing. With several packages on the shelf, which of them the
                 * customer turned down is not something this screen knows, and
                 * recording an arbitrary one would be inventing the answer.
                 *
                 * Nothing is bought here any more, so there is no price or tax
                 * version to carry: a package is sold under Optional products,
                 * against the server's own quote.
                 */
                packageId:
                  protectionDecision !== null && protectionPackages.length === 1
                    ? (protectionPackages[0]?.id ?? null)
                    : null,
                currentDecision: currentProtectionDecision,
                acknowledge: agreedProtection !== null && protectionAcknowledged,
              },
            }
          : {}),
      })
      toast.success(
        phase === 'pickup' ? 'Vehicle handed over' : 'Return recorded',
        phase === 'pickup'
          ? 'The contract is now out with the customer.'
          : 'Add any final charges, then complete the rental.',
      )
      changeOpen(false)
    } catch (error) {
      toast.error('Could not save this', toErrorMessage(error))
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent
        title={phase === 'pickup' ? 'Check the vehicle out' : 'Record the return'}
        description={
          phase === 'pickup'
            ? 'What you record here is what the customer is measured against when they bring it back.'
            : 'Compare this against the condition at hand-over before you close the contract.'
        }
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => changeOpen(false)} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => void submit()}
              isLoading={mutation.isPending}
              disabled={
                vehicleChanged ||
                odometerBelowPrevious ||
                fuelShapeInvalid ||
                protectionRefusal !== null ||
                (phase === 'pickup' &&
                  isEarlyHandover &&
                  (repriceEarlyHandover === null ||
                    earlyHandoverInFuture ||
                    previewRefused ||
                    !previewQuote?.quote_id ||
                    earlyPreview.isFetching ||
                    acceptedQuoteToken !== quoteAcceptanceToken))
              }
            >
              {phase === 'pickup' ? 'Hand over' : 'Record return'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field
            label={phase === 'pickup' ? 'Handed over at' : 'Returned at'}
            required
            {...(errors.at || earlyHandoverInFuture
              ? { error: errors.at ?? FUTURE_HANDOVER_MESSAGE }
              : {})}
          >
            <Input
              type="datetime-local"
              value={at}
              onChange={(event) => {
                setAt(event.target.value)
                clearFieldError('at')
                setAcceptedQuoteToken(null)
              }}
            />
          </Field>

          {vehicleChanged ? (
            <Alert tone="critical" title="The vehicle on this rental changed">
              This rental is no longer on the vehicle the dialog opened against. Close and reopen it
              so the readings, the mileage check and any amendment describe the vehicle in front of
              you.
            </Alert>
          ) : null}

          {readingsPending ? (
            <p className="text-ink-subtle text-[0.75rem]" role="status" aria-live="polite">
              Looking up the last recorded readings…
            </p>
          ) : null}

          {readingsUnavailable ? (
            <Alert tone="caution" title="Previous readings are unavailable">
              The last recorded readings for this vehicle could not be loaded. Read the odometer and{' '}
              {energyWord.toLowerCase()} from the vehicle itself and record them below.
            </Alert>
          ) : null}

          {phase === 'return' ? (
            <ReadingsReference
              title="At check-out"
              description="What was recorded when the customer collected the vehicle. The return is measured against these."
              odometer={checkoutReferenceOdometer}
              energy={checkoutReferenceEnergy}
              energyLabel={energyWord}
              energyIcon={EnergyIcon}
              distanceUnit={distanceUnit}
              locale={locale}
              timeZone={timeZone}
            />
          ) : null}

          {phase === 'pickup' || latestDiffersFromCheckout ? (
            <ReadingsReference
              title={phase === 'pickup' ? 'Last recorded readings' : 'Latest recorded readings'}
              description={
                phase === 'pickup'
                  ? 'For reference. Record what the vehicle shows now in the boxes below.'
                  : 'Recorded on this vehicle since it went out. Shown for information; the check-out readings above stay the baseline.'
              }
              odometer={referenceOdometer}
              energy={referenceEnergy}
              energyLabel={energyWord}
              energyIcon={EnergyIcon}
              distanceUnit={distanceUnit}
              locale={locale}
              timeZone={timeZone}
            >
              {canCopyReadings ? (
                copyConflict ? (
                  <div className="space-y-1.5" role="alert">
                    <p className="text-ink text-[0.75rem]">
                      Using the last recorded readings would replace what you have already typed.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={applyLastRecorded}
                      >
                        Replace what I typed
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setCopyConflict(false)}
                      >
                        Keep what I typed
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button type="button" size="sm" variant="secondary" onClick={requestLastRecorded}>
                    Use last recorded readings
                  </Button>
                )
              ) : null}
            </ReadingsReference>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={
                <span className="inline-flex items-center gap-1.5">
                  <Gauge className="size-4 shrink-0" aria-hidden="true" />
                  {`Odometer (${distanceUnit})`}
                </span>
              }
              required
              {...(errors.odometer
                ? { error: errors.odometer }
                : odometerBelowPrevious && odometerBelowMessage
                  ? { error: odometerBelowMessage }
                  : {})}
            >
              <Input
                value={odometer}
                inputMode="numeric"
                onChange={(event) => {
                  setOdometer(event.target.value)
                  clearFieldError('odometer')
                  setAcceptedQuoteToken(null)
                }}
              />
            </Field>

            {/*
              "Fuel (%)" on an electric car asks the desk to translate what the
              dashboard in front of them shows. The column, the number and the
              units are the same either way; only the noun and its glyph follow
              the vehicle -- and never a charging glyph, which nothing records.

              NO PLACEHOLDER. This box used to show a greyed-out "100", which on
              a screen reads as a value already there. An unrecorded percentage
              is not a full tank; it is unrecorded, and it is saved as null.
            */}
            <Field
              label={
                <span className="inline-flex items-center gap-1.5">
                  <EnergyIcon className="size-4 shrink-0" aria-hidden="true" />
                  {`${energyWord} (%)`}
                </span>
              }
              {...(errors.fuelPercent
                ? { error: errors.fuelPercent }
                : fuelShapeInvalid
                  ? { error: 'Enter a whole percentage between 0 and 100, or leave it empty.' }
                  : {})}
            >
              <Input
                value={fuelPercent}
                inputMode="numeric"
                onChange={(event) => {
                  setFuelPercent(event.target.value)
                  clearFieldError('fuelPercent')
                  setAcceptedQuoteToken(null)
                }}
              />
            </Field>
          </div>

          <Field
            label="Condition"
            hint="Marks, damage, anything the customer should be shown now rather than argued about later."
          >
            <Textarea
              value={notes}
              rows={4}
              maxLength={4000}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>

          {asksProtection ? (
            <section
              className="space-y-3 rounded-md border border-border p-3"
              aria-labelledby="handover-protection-title"
            >
              <div>
                <h3 id="handover-protection-title" className="text-sm font-semibold">
                  {agreedProtection ? 'Agreed protection' : 'Vehicle protection'}
                </h3>
                <p className="text-ink-subtle text-xs">
                  {agreedProtection
                    ? 'Go through these terms with the customer before you hand the keys over. They were agreed when the package was added to this rental and are shown exactly as agreed.'
                    : 'Record what the customer decided. Nothing is chosen for them, and a hand-over cannot be saved until this is answered.'}
                </p>
              </div>

              {agreedProtection ? (
                <>
                  {/*
                    Read-only, and every figure is the RENTAL'S, not the
                    catalogue's. A package whose price, excess or wording moved
                    after this customer bought it still reads back here as they
                    agreed it, because these come from the snapshot frozen on
                    the rental rather than from what the agency sells today.
                  */}
                  <dl
                    className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm"
                    role="group"
                    aria-label="Agreed protection terms"
                  >
                    <dt>Package</dt>
                    <dd className="text-right">{agreedProtection.productName}</dd>
                    <dt>Cover</dt>
                    <dd className="text-right">
                      {describeProtectionClassification(agreedProtection.classification)}
                    </dd>
                    {agreedProtection.unitPriceMinor !== null ? (
                      <>
                        <dt>Agreed daily rate</dt>
                        <dd className="text-right tabular-nums">
                          {formatMoney(agreedProtection.unitPriceMinor, currency, { locale })}
                        </dd>
                      </>
                    ) : null}
                    {agreedProtection.billableDays !== null ? (
                      <>
                        <dt>Applies for</dt>
                        <dd className="text-right tabular-nums">
                          {agreedProtection.billableDays}{' '}
                          {agreedProtection.billableDays === 1 ? 'day' : 'days'}
                        </dd>
                      </>
                    ) : null}
                    {agreedProtection.chargeMinor !== null ? (
                      <>
                        <dt>Protection subtotal</dt>
                        <dd className="text-right tabular-nums">
                          {formatMoney(agreedProtection.chargeMinor, currency, { locale })}
                        </dd>
                      </>
                    ) : null}
                    {agreedProtection.taxes.map((tax) => (
                      <Fragment key={`${tax.displayName}-${tax.ratePpm}`}>
                        <dt>
                          {tax.displayName} ({formatTaxRatePpm(tax.ratePpm)})
                        </dt>
                        <dd className="text-right tabular-nums">
                          {formatMoney(tax.taxMinor, currency, { locale })}
                        </dd>
                      </Fragment>
                    ))}
                    {agreedProtection.taxes.length === 0 ? (
                      <>
                        <dt>Tax</dt>
                        <dd className="text-right">Not taxed</dd>
                      </>
                    ) : null}
                    {agreedProtection.totalMinor !== null ? (
                      <>
                        <dt className="font-medium">Total protection charge</dt>
                        <dd className="text-right font-medium tabular-nums">
                          {formatMoney(agreedProtection.totalMinor, currency, { locale })}
                        </dd>
                      </>
                    ) : null}
                    {agreedProtection.excessMinor !== null ? (
                      <>
                        <dt>Customer excess</dt>
                        <dd className="text-right tabular-nums">
                          {formatMoney(agreedProtection.excessMinor, currency, { locale })}
                        </dd>
                      </>
                    ) : null}
                  </dl>

                  {agreedProtection.conditions ? (
                    <p className="text-ink-subtle text-xs">
                      <span className="font-medium">What it covers. </span>
                      {agreedProtection.conditions}
                    </p>
                  ) : null}
                  {agreedProtection.exclusions ? (
                    <p className="text-ink-subtle text-xs">
                      <span className="font-medium">What it does not cover. </span>
                      {agreedProtection.exclusions}
                    </p>
                  ) : null}

                  {/*
                    The route back, named rather than implied. A customer who
                    wants a different package is a change to what they are
                    buying, so it happens where buying happens -- not by
                    offering a second purchase control here, which is the
                    duplicate workflow this screen exists to remove.
                  */}
                  <p className="text-ink-subtle text-xs">
                    To change the package, close this and amend the rental under Optional products.
                    Protection is bought, replaced and removed there.
                  </p>

                  <Field
                    label="Reviewed with the customer"
                    required
                    {...(errors.protection ? { error: errors.protection } : {})}
                  >
                    <label className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={protectionAcknowledged}
                        onChange={(event) => {
                          setProtectionAcknowledged(event.target.checked)
                          clearFieldError('protection')
                        }}
                      />
                      <span>
                        I have been through the protection above with the customer, including the
                        excess they remain responsible for.
                      </span>
                    </label>
                  </Field>

                  {/*
                    Said plainly, because the difference matters legally. This
                    records a member of staff. The customer's signature is a
                    separate fact, captured on the agreement.
                  */}
                  <p className="text-ink-subtle text-xs" role="status">
                    Recorded against your name and the time the hand-over is saved. This is a staff
                    confirmation, not a customer signature.
                  </p>
                </>
              ) : (
                <>
                  {/*
                    An unread catalogue is not an empty one.

                    Both look the same from here -- no packages, so nothing was
                    on offer -- and the difference matters enormously, because
                    the answer that remains is "not offered" and a decision
                    cannot be revised once the vehicle is out. A slow or failed
                    read would otherwise write that permanently onto a rental
                    where protection was on the shelf all along.
                  */}
                  {protectionCatalogueState === 'loading' ? (
                    <Alert tone="caution" title="Still reading the protection packages">
                      What this agency offers has not loaded yet. Wait for it: until it is read,
                      this rental must not be recorded as one where protection was never offered.
                    </Alert>
                  ) : protectionCatalogueState === 'error' ? (
                    <Alert tone="critical" title="The protection packages could not be read">
                      What this agency offers could not be loaded, so the decision cannot be
                      recorded against it. Refresh and try again.
                    </Alert>
                  ) : protectionPackages.length === 0 ? (
                    <Alert tone="info" title="No protection package is configured">
                      This agency has no protection package available for selection, so there was
                      nothing to offer on this rental. Record it as not applicable.
                    </Alert>
                  ) : (
                    <Alert tone="info" title="No protection was added to this rental">
                      {protectionPackages.length === 1
                        ? 'One package was available.'
                        : `${protectionPackages.length} packages were available.`}{' '}
                      If the customer wants cover, close this and add it under Optional products —
                      protection is bought there, not here.
                    </Alert>
                  )}

                  <Field
                    label="The customer's decision"
                    required
                    {...(errors.protection ? { error: errors.protection } : {})}
                  >
                    <Select
                      value={protectionDecision ?? ''}
                      onChange={(event) => changeProtectionDecision(event.target.value)}
                      disabled={protectionCatalogueState !== 'ready'}
                      placeholder="Choose what the customer decided"
                      options={CHECKOUT_PROTECTION_DECISIONS.map((value) => ({
                        value,
                        label: CHECKOUT_PROTECTION_DECISION_LABELS[value],
                      }))}
                    />
                  </Field>

                  {protectionDecision !== null ? (
                    <p className="text-ink-subtle text-xs" role="status">
                      Recorded as {describeProtectionDecision(protectionDecision)}, against your
                      name and the time the hand-over is saved. This is not a customer signature.
                    </p>
                  ) : null}
                </>
              )}
            </section>
          ) : null}

          {phase === 'return' ? (
            <ReturnReconciliation
              data={reconciliation.data}
              isPending={proposedOdometer !== null && reconciliation.isPending}
              locale={locale}
            />
          ) : null}

          {phase === 'pickup' ? (
            <Alert tone="info" title="The vehicle's mileage moves with this">
              Saving updates the vehicle's own odometer, so the fleet stays accurate without a
              second step.
            </Alert>
          ) : null}
          {phase === 'pickup' && isEarlyHandover ? (
            <>
              <Alert tone="caution" title="This changes the agreed rental schedule">
                Scheduled collection: {new Date(startsAt).toLocaleString(locale, { timeZone })}. The
                earlier handover will become the rental start and recalculate applicable per-day
                products. Record it as the time the vehicle actually went out, which cannot be in
                the future.
              </Alert>
              <Field label="Agreed hire price" required>
                <Select
                  value={
                    repriceEarlyHandover === null ? '' : repriceEarlyHandover ? 'reprice' : 'keep'
                  }
                  onChange={(event) => {
                    const value = event.target.value
                    setRepriceEarlyHandover(value === '' ? null : value === 'reprice')
                    setDailyRateInput('')
                    setAcceptedQuoteToken(null)
                  }}
                  placeholder="Choose how to price the changed schedule"
                  options={[
                    { value: 'keep', label: 'Keep the agreed hire price' },
                    { value: 'reprice', label: 'Reprice the base hire' },
                  ]}
                />
              </Field>
              {repriceEarlyHandover ? (
                <div className="space-y-1">
                  <Field label="Revised daily hire rate" required>
                    <Input
                      inputMode="decimal"
                      value={dailyRateInput}
                      onChange={(event) => {
                        setDailyRateInput(event.target.value)
                        setAcceptedQuoteToken(null)
                      }}
                      aria-describedby="early-handover-rate-reference"
                    />
                  </Field>
                  <p id="early-handover-rate-reference" className="text-ink-subtle text-xs">
                    Current agreed rate for reference:{' '}
                    {formatMoney(currentDailyRateMinor, currency, { locale })}. The revised rate is
                    used only after you review and confirm the quote.
                  </p>
                  {dailyRateInput.trim() !== '' && acceptedDailyRateMinor === null ? (
                    <p className="text-danger text-xs" role="alert">
                      Enter a valid amount using {currency} precision and supported monetary range.
                    </p>
                  ) : null}
                </div>
              ) : null}
              {repriceEarlyHandover === true && acceptedDailyRateMinor === null ? (
                <p className="text-ink-subtle text-sm" role="status">
                  Enter the revised daily rate to request an authoritative preview.
                </p>
              ) : null}
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={issueAgreement}
                  onChange={(event) => setIssueAgreement(event.target.checked)}
                  className="mt-0.5 size-4 rounded border-border accent-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                />
                <span>Issue an updated rental agreement after this amendment</span>
              </label>
              {previewRefused ? (
                /* Alert already carries role="alert" for a critical tone. */
                <div className="space-y-2">
                  <Alert tone="critical" title="This amendment was refused">
                    {toErrorMessage(earlyPreview.error)}
                  </Alert>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    isLoading={earlyPreview.isFetching}
                    disabled={earlyPreview.isFetching}
                    onClick={() => void earlyPreview.refetch()}
                  >
                    Retry preview
                  </Button>
                </div>
              ) : earlyPreview.isFetching ? (
                <p className="text-ink-subtle text-sm" role="status" aria-live="polite">
                  Checking availability and recalculating the rental…
                </p>
              ) : null}
              {previewQuote ? (
                <section
                  className="rounded-md border border-border p-3"
                  aria-label="Early handover financial preview"
                >
                  <h3 className="text-sm font-semibold">Revised schedule and total</h3>
                  <p className="mt-1 text-sm">
                    Collection:{' '}
                    {new Date(previewQuote.scheduled_start).toLocaleString(locale, {
                      timeZone,
                    })}{' '}
                    →{' '}
                    {new Date(previewQuote.actual_handover_at).toLocaleString(locale, {
                      timeZone,
                    })}
                  </p>
                  <p className="text-sm">
                    Scheduled return remains{' '}
                    {new Date(previewQuote.scheduled_end).toLocaleString(locale, { timeZone })}.
                  </p>
                  <p className="mt-1 text-sm">
                    {previewQuote.original_billable_days} to {previewQuote.revised_billable_days}{' '}
                    billable days
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                    <span>Base hire before</span>
                    <span className="text-right tabular-nums">
                      {formatMoney(previewQuote.original_base_hire_minor, currency, {
                        locale,
                      })}
                    </span>
                    <span>Base hire after</span>
                    <span className="text-right tabular-nums">
                      {formatMoney(previewQuote.revised_base_hire_minor, currency, { locale })}
                    </span>
                    <span>All charges before tax, before</span>
                    <span className="text-right tabular-nums">
                      {formatMoney(
                        previewQuote.original_total_minor - previewQuote.original_tax_minor,
                        currency,
                        { locale },
                      )}
                    </span>
                    <span>All charges before tax, after</span>
                    <span className="text-right tabular-nums">
                      {formatMoney(
                        previewQuote.revised_total_minor - previewQuote.revised_tax_minor,
                        currency,
                        { locale },
                      )}
                    </span>
                    <span>Original recorded tax</span>
                    <span className="text-right tabular-nums">
                      {formatMoney(previewQuote.original_tax_minor, currency, { locale })}
                    </span>
                    <span>Revised recorded tax</span>
                    <span className="text-right tabular-nums">
                      {formatMoney(previewQuote.revised_tax_minor, currency, { locale })}
                    </span>
                  </div>
                  <div className="mt-2 space-y-1 border-t border-border pt-2 text-sm">
                    <h4 className="font-medium">Original recorded tax components</h4>
                    {previewQuote.original_tax_facts.components.map((tax) => (
                      <p
                        key={`original-${tax.tax_version_id}`}
                        className="flex justify-between gap-3"
                      >
                        <span>{tax.display_name}</span>
                        <span className="tabular-nums">
                          {formatMoney(tax.tax_minor, currency, { locale })}
                        </span>
                      </p>
                    ))}
                    {previewQuote.original_tax_facts.legacy ? (
                      <p className="flex justify-between gap-3">
                        <span>
                          {previewQuote.original_tax_facts.legacy.display_name} (original tax
                          record)
                        </span>
                        <span className="tabular-nums">
                          {formatMoney(previewQuote.original_tax_facts.legacy.tax_minor, currency, {
                            locale,
                          })}
                        </span>
                      </p>
                    ) : null}
                    <h4 className="mt-2 font-medium">Revised individual taxes</h4>
                    {previewQuote.revised_tax_facts.components.map((tax) => (
                      <p key={tax.tax_version_id} className="flex justify-between gap-3">
                        <span>{tax.display_name}</span>
                        <span className="tabular-nums">
                          {formatMoney(tax.tax_minor, currency, { locale })}
                        </span>
                      </p>
                    ))}
                    {previewQuote.revised_tax_facts.legacy ? (
                      <p className="flex justify-between gap-3">
                        <span>
                          {previewQuote.revised_tax_facts.legacy.display_name} (original tax record)
                        </span>
                        <span className="tabular-nums">
                          {formatMoney(previewQuote.revised_tax_facts.legacy.tax_minor, currency, {
                            locale,
                          })}
                        </span>
                      </p>
                    ) : null}
                  </div>
                  {previewQuote.credit_note_tax_facts.length > 0 ? (
                    <div className="mt-2 space-y-1 border-t border-border pt-2 text-sm">
                      <h4 className="font-medium">
                        Credit-note tax adjustments, recorded separately
                      </h4>
                      {previewQuote.credit_note_tax_facts.map((credit) => (
                        <div key={credit.document_number}>
                          <p className="flex justify-between gap-3">
                            <span>{credit.document_number} tax adjustment</span>
                            <span className="tabular-nums">
                              {credit.tax_minor === null
                                ? 'Attribution unavailable'
                                : formatMoney(credit.tax_minor, currency, { locale })}
                            </span>
                          </p>
                          {credit.allocations.flatMap((allocation) =>
                            (allocation.components ?? []).map((component, index) => (
                              <p
                                key={`${credit.document_number}-${component.display_name ?? 'tax'}-${index}`}
                                className="flex justify-between gap-3 ps-3 text-ink-subtle"
                              >
                                <span>
                                  {allocation.description ??
                                    component.display_name ??
                                    'Tax component'}
                                </span>
                                <span className="tabular-nums">
                                  {formatMoney(component.tax_minor, currency, { locale })}
                                </span>
                              </p>
                            )),
                          )}
                        </div>
                      ))}
                      <p className="text-ink-subtle">
                        These frozen credit-note amounts are shown separately and are not netted
                        into the original recorded charge-tax totals above.
                      </p>
                    </div>
                  ) : null}
                  {/*
                    What this rental's protection decision actually is.

                    This line used to read the old `protection_accepted`
                    boolean and print "declined" for anything falsy. The boolean
                    only ever meant "no protection line exists", which is just
                    as true of a rental nobody was offered cover on -- so the
                    quote told the desk a customer had refused something they
                    were never asked about, and the desk read it aloud. Four
                    states now, and "we were not told" is one of them.
                  */}
                  <p className="mt-1 text-sm">
                    Protection: {describeProtectionDecision(previewQuote.protection_decision)}
                    {previewQuote.protection_decision === 'accepted'
                      ? ', continuing across the revised schedule'
                      : ''}
                  </p>
                  {(previewQuote.optional_products ?? []).map((product) => {
                    const original = previewQuote.original_optional_products.find(
                      (line) => line.product_id === product.product_id,
                    )
                    return (
                      <div className="mt-2 space-y-1 text-sm" key={product.line_id}>
                        <div className="flex justify-between gap-3">
                          <span>
                            {product.description} ({product.pricing_basis.replace('_', ' ')})
                          </span>
                          <span>{formatMoney(product.amount_minor, currency, { locale })}</span>
                        </div>
                        <p className="text-ink-subtle">
                          {original
                            ? `Previously ${formatMoney(original.amount_minor, currency, { locale })} → revised ${formatMoney(product.amount_minor, currency, { locale })}`
                            : 'Added for the revised schedule'}
                        </p>
                        <p className="text-ink-subtle">
                          {product.pricing_basis === 'per_day'
                            ? `${product.billable_days} days × ${formatMoney(product.unit_price_minor, currency, { locale })}`
                            : product.pricing_basis === 'per_unit'
                              ? `${product.quantity} units × ${formatMoney(product.unit_price_minor, currency, { locale })}`
                              : `Once per rental at ${formatMoney(product.unit_price_minor, currency, { locale })}`}
                        </p>
                        {product.taxes.map((tax) => (
                          <p
                            className="flex justify-between gap-3 text-ink-subtle"
                            key={`${product.line_id}-${tax.display_name}`}
                          >
                            <span>{tax.display_name}</span>
                            <span>{formatMoney(tax.tax_minor, currency, { locale })}</span>
                          </p>
                        ))}
                      </div>
                    )
                  })}
                  <div className="mt-2 flex justify-between gap-3 text-sm">
                    <span>Previous rental total</span>
                    <span>
                      {formatMoney(previewQuote.original_total_minor, currency, { locale })}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 text-sm font-semibold">
                    <span>Revised rental total</span>
                    <span>
                      {formatMoney(previewQuote.revised_total_minor, currency, { locale })}
                    </span>
                  </div>
                  <p className="flex justify-between gap-3 text-sm">
                    <span>Financial change</span>
                    <span className="tabular-nums">
                      {formatMoney(previewQuote.financial_change_minor, currency, { locale })}
                    </span>
                  </p>
                  <div className="mt-2 border-t border-border pt-2 text-sm">
                    <h4 className="font-medium">Customer settlement before → after</h4>
                    <p>
                      Customer credits applied:{' '}
                      {formatMoney(
                        previewQuote.original_settlement.customer_credit_minor,
                        currency,
                        { locale },
                      )}{' '}
                      →{' '}
                      {formatMoney(
                        previewQuote.revised_settlement.customer_credit_minor,
                        currency,
                        { locale },
                      )}
                    </p>
                    <p>
                      Adjusted obligation:{' '}
                      {formatMoney(
                        previewQuote.original_settlement.adjusted_obligation_minor,
                        currency,
                        { locale },
                      )}{' '}
                      →{' '}
                      {formatMoney(
                        previewQuote.revised_settlement.adjusted_obligation_minor,
                        currency,
                        { locale },
                      )}
                    </p>
                    <p>
                      Payments:{' '}
                      {formatMoney(previewQuote.original_settlement.payments_minor, currency, {
                        locale,
                      })}{' '}
                      →{' '}
                      {formatMoney(previewQuote.revised_settlement.payments_minor, currency, {
                        locale,
                      })}
                    </p>
                    <p>
                      Outstanding:{' '}
                      {formatMoney(previewQuote.original_settlement.outstanding_minor, currency, {
                        locale,
                      })}{' '}
                      →{' '}
                      {formatMoney(previewQuote.revised_settlement.outstanding_minor, currency, {
                        locale,
                      })}
                    </p>
                    <p>
                      Available customer credit:{' '}
                      {formatMoney(
                        previewQuote.original_settlement.available_customer_credit_minor,
                        currency,
                        { locale },
                      )}{' '}
                      →{' '}
                      {formatMoney(
                        previewQuote.revised_settlement.available_customer_credit_minor,
                        currency,
                        { locale },
                      )}
                    </p>
                    {previewQuote.invoice_guidance ? (
                      <p className="mt-1 text-ink-subtle">{previewQuote.invoice_guidance}</p>
                    ) : null}
                    {previewQuote.current_invoice ? (
                      <p className="mt-1 text-ink-subtle">
                        Current issued invoice: {previewQuote.current_invoice.document_number}.
                      </p>
                    ) : null}
                    {previewQuote.deposit_position ? (
                      <p className="mt-1 text-ink-subtle">
                        Deposit held separately:{' '}
                        {formatMoney(
                          Number(previewQuote.deposit_position.held_minor ?? 0),
                          currency,
                          { locale },
                        )}
                      </p>
                    ) : null}
                  </div>
                  <label className="mt-3 flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={acceptedQuoteToken === quoteAcceptanceToken}
                      onChange={(event) => {
                        setAcceptedQuoteToken(event.target.checked ? quoteAcceptanceToken : null)
                      }}
                      className="mt-0.5 size-4 rounded border-border accent-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                    />
                    <span>
                      I accept this revised schedule and financial preview
                      {repriceEarlyHandover
                        ? `, including the ${formatMoney(acceptedDailyRateMinor!, currency, { locale })} daily hire rate`
                        : ''}
                      .
                    </span>
                  </label>
                </section>
              ) : null}
            </>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}
