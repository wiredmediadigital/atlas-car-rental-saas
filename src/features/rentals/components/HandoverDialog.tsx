import { useEffect, useState } from 'react'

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
import { energyLabel } from '@/features/vehicles/energy'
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
import { handoverSchema } from '../schemas'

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
  /** For the money the return settles. The agency's, not the browser's. */
  locale: string
  currency: string
  startsAt: string
  currentDailyRateMinor: number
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
  locale,
  currency,
  startsAt,
  currentDailyRateMinor,
}: HandoverDialogProps) {
  const toast = useToast()
  const checkOut = useCheckOutRental(rentalId)
  const checkIn = useCheckInRental(rentalId)
  const mutation = phase === 'pickup' ? checkOut : checkIn

  const [odometer, setOdometer] = useState(currentOdometer === null ? '' : String(currentOdometer))
  const [fuelPercent, setFuelPercent] = useState('')
  const [notes, setNotes] = useState('')
  const [at, setAt] = useState(() => toDateTimeLocalValue(new Date(), timeZone))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [repriceEarlyHandover, setRepriceEarlyHandover] = useState<boolean | null>(null)
  const [dailyRateInput, setDailyRateInput] = useState('')
  const [issueAgreement, setIssueAgreement] = useState(false)
  const [acceptedQuoteToken, setAcceptedQuoteToken] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())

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

  const changeOpen = (nextOpen: boolean) => {
    if (!nextOpen) {
      setRepriceEarlyHandover(null)
      setDailyRateInput('')
      setIssueAgreement(false)
      setAcceptedQuoteToken(null)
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

    try {
      let quoteId: string | undefined
      if (phase === 'pickup' && instant.getTime() < Date.parse(startsAt)) {
        if (instant.getTime() > Date.now() + EARLY_HANDOVER_FUTURE_TOLERANCE_MS) {
          setErrors({ at: FUTURE_HANDOVER_MESSAGE })
          return
        }
        let preview = previewQuote
        if (!preview) {
          const refreshed = await earlyPreview.refetch()
          if (refreshed.error) {
            // The server said why. Saying it is the whole of R4.1-12.
            toast.error('Amendment preview unavailable', toErrorMessage(refreshed.error))
            return
          }
          preview = refreshed.data
        }
        if (!preview?.quote_id) {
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
                phase === 'pickup' &&
                isEarlyHandover &&
                (repriceEarlyHandover === null ||
                  earlyHandoverInFuture ||
                  previewRefused ||
                  !previewQuote?.quote_id ||
                  earlyPreview.isFetching ||
                  acceptedQuoteToken !== quoteAcceptanceToken)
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

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={`Odometer (${distanceUnit})`}
              required
              {...(errors.odometer ? { error: errors.odometer } : {})}
              {...(currentOdometer !== null
                ? { hint: `Last recorded: ${currentOdometer.toLocaleString()} ${distanceUnit}` }
                : {})}
            >
              <Input
                value={odometer}
                inputMode="numeric"
                onChange={(event) => {
                  setOdometer(event.target.value)
                  clearFieldError('odometer')
                }}
              />
            </Field>

            {/*
              "Fuel (%)" on an electric car asks the desk to translate what the
              dashboard in front of them shows. The column, the number and the
              units are the same either way; only the noun follows the vehicle.
            */}
            <Field
              label={`${energyLabel(fuelType)} (%)`}
              {...(errors.fuelPercent ? { error: errors.fuelPercent } : {})}
            >
              <Input
                value={fuelPercent}
                inputMode="numeric"
                placeholder="100"
                onChange={(event) => {
                  setFuelPercent(event.target.value)
                  clearFieldError('fuelPercent')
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
                  <p className="mt-1 text-sm">
                    Protection:{' '}
                    {previewQuote.protection_accepted
                      ? 'accepted for the full revised rental duration'
                      : 'declined'}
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
