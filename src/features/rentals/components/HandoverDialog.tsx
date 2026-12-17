import { useState } from 'react'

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
import { fromDateTimeLocalValue, toDateTimeLocalValue } from '@/lib/datetime/timezone'
import { formatMoney, parseMoneyToMinor } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'

import {
  useCheckInRental,
  useCheckOutRental,
  useDistanceReconciliation,
  useEarlyHandoverPreview,
} from '../queries'
import { handoverSchema } from '../schemas'

import { ReturnReconciliation } from './ReturnReconciliation'

export interface HandoverDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  rentalId: string
  phase: 'pickup' | 'return'
  timeZone: string
  distanceUnit: 'km' | 'mi'
  /** The last known reading, so the desk can see what it is starting from. */
  currentOdometer: number | null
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

  const changeOpen = (nextOpen: boolean) => {
    if (!nextOpen) setRepriceEarlyHandover(null)
    onOpenChange(nextOpen)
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
      repriceEarlyHandover !== null &&
      (repriceEarlyHandover === false || acceptedDailyRateMinor !== null),
  })

  const quoteAcceptanceToken = `${quoteInputKey}|${earlyPreview.data?.quote_id ?? ''}`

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
        const preview = earlyPreview.data ?? (await earlyPreview.refetch()).data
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
                  !earlyPreview.data?.quote_id ||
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
            {...(errors.at ? { error: errors.at } : {})}
          >
            <Input
              type="datetime-local"
              value={at}
              onChange={(event) => setAt(event.target.value)}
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
                onChange={(event) => setOdometer(event.target.value)}
              />
            </Field>

            <Field label="Fuel (%)" {...(errors.fuelPercent ? { error: errors.fuelPercent } : {})}>
              <Input
                value={fuelPercent}
                inputMode="numeric"
                placeholder="100"
                onChange={(event) => setFuelPercent(event.target.value)}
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
                products.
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
              {earlyPreview.isError ? (
                <div className="space-y-2" role="status" aria-live="polite">
                  <Alert tone="critical" title="Amendment preview unavailable">
                    {toErrorMessage(earlyPreview.error)} Review the handover time and pricing
                    choice, then retry the preview.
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
              {earlyPreview.data ? (
                <section
                  className="rounded-md border border-border p-3"
                  aria-label="Early handover financial preview"
                >
                  <h3 className="text-sm font-semibold">Revised schedule and total</h3>
                  <p className="mt-1 text-sm">
                    Collection:{' '}
                    {new Date(earlyPreview.data.scheduled_start).toLocaleString(locale, {
                      timeZone,
                    })}{' '}
                    →{' '}
                    {new Date(earlyPreview.data.actual_handover_at).toLocaleString(locale, {
                      timeZone,
                    })}
                  </p>
                  <p className="text-sm">
                    Scheduled return remains{' '}
                    {new Date(earlyPreview.data.scheduled_end).toLocaleString(locale, { timeZone })}
                    .
                  </p>
                  <p className="mt-1 text-sm">
                    {earlyPreview.data.original_billable_days} to{' '}
                    {earlyPreview.data.revised_billable_days} billable days
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                    <span>Base hire before</span>
                    <span className="text-right tabular-nums">
                      {formatMoney(earlyPreview.data.original_base_hire_minor, currency, {
                        locale,
                      })}
                    </span>
                    <span>Base hire after</span>
                    <span className="text-right tabular-nums">
                      {formatMoney(earlyPreview.data.revised_base_hire_minor, currency, { locale })}
                    </span>
                    <span>Subtotal before tax</span>
                    <span className="text-right tabular-nums">
                      {formatMoney(earlyPreview.data.original_subtotal_minor, currency, { locale })}
                    </span>
                    <span>Revised subtotal</span>
                    <span className="text-right tabular-nums">
                      {formatMoney(earlyPreview.data.revised_subtotal_minor, currency, { locale })}
                    </span>
                    <span>Original recorded tax</span>
                    <span className="text-right tabular-nums">
                      {formatMoney(earlyPreview.data.original_tax_minor, currency, { locale })}
                    </span>
                    <span>Revised recorded tax</span>
                    <span className="text-right tabular-nums">
                      {formatMoney(earlyPreview.data.revised_tax_minor, currency, { locale })}
                    </span>
                  </div>
                  <div className="mt-2 space-y-1 border-t border-border pt-2 text-sm">
                    <h4 className="font-medium">Original recorded tax components</h4>
                    {earlyPreview.data.original_tax_facts.components.map((tax) => (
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
                    {earlyPreview.data.original_tax_facts.legacy ? (
                      <p className="flex justify-between gap-3">
                        <span>
                          {earlyPreview.data.original_tax_facts.legacy.display_name} (original tax
                          record)
                        </span>
                        <span className="tabular-nums">
                          {formatMoney(
                            earlyPreview.data.original_tax_facts.legacy.tax_minor,
                            currency,
                            { locale },
                          )}
                        </span>
                      </p>
                    ) : null}
                    <h4 className="mt-2 font-medium">Revised individual taxes</h4>
                    {earlyPreview.data.revised_tax_facts.components.map((tax) => (
                      <p key={tax.tax_version_id} className="flex justify-between gap-3">
                        <span>{tax.display_name}</span>
                        <span className="tabular-nums">
                          {formatMoney(tax.tax_minor, currency, { locale })}
                        </span>
                      </p>
                    ))}
                    {earlyPreview.data.revised_tax_facts.legacy ? (
                      <p className="flex justify-between gap-3">
                        <span>
                          {earlyPreview.data.revised_tax_facts.legacy.display_name} (original tax
                          record)
                        </span>
                        <span className="tabular-nums">
                          {formatMoney(
                            earlyPreview.data.revised_tax_facts.legacy.tax_minor,
                            currency,
                            { locale },
                          )}
                        </span>
                      </p>
                    ) : null}
                  </div>
                  {earlyPreview.data.credit_note_tax_facts.length > 0 ? (
                    <div className="mt-2 space-y-1 border-t border-border pt-2 text-sm">
                      <h4 className="font-medium">
                        Credit-note tax adjustments, recorded separately
                      </h4>
                      {earlyPreview.data.credit_note_tax_facts.map((credit) => (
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
                    {earlyPreview.data.protection_accepted
                      ? 'accepted for the full revised rental duration'
                      : 'declined'}
                  </p>
                  {(earlyPreview.data.optional_products ?? []).map((product) => {
                    const original = earlyPreview.data.original_optional_products.find(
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
                      {formatMoney(earlyPreview.data.original_total_minor, currency, { locale })}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 text-sm font-semibold">
                    <span>Revised rental total</span>
                    <span>
                      {formatMoney(earlyPreview.data.revised_total_minor, currency, { locale })}
                    </span>
                  </div>
                  <p className="flex justify-between gap-3 text-sm">
                    <span>Financial change</span>
                    <span className="tabular-nums">
                      {formatMoney(earlyPreview.data.financial_change_minor, currency, { locale })}
                    </span>
                  </p>
                  <div className="mt-2 border-t border-border pt-2 text-sm">
                    <h4 className="font-medium">Customer settlement before → after</h4>
                    <p>
                      Customer credits applied:{' '}
                      {formatMoney(
                        earlyPreview.data.original_settlement.customer_credit_minor,
                        currency,
                        { locale },
                      )}{' '}
                      →{' '}
                      {formatMoney(
                        earlyPreview.data.revised_settlement.customer_credit_minor,
                        currency,
                        { locale },
                      )}
                    </p>
                    <p>
                      Adjusted obligation:{' '}
                      {formatMoney(
                        earlyPreview.data.original_settlement.adjusted_obligation_minor,
                        currency,
                        { locale },
                      )}{' '}
                      →{' '}
                      {formatMoney(
                        earlyPreview.data.revised_settlement.adjusted_obligation_minor,
                        currency,
                        { locale },
                      )}
                    </p>
                    <p>
                      Payments:{' '}
                      {formatMoney(earlyPreview.data.original_settlement.payments_minor, currency, {
                        locale,
                      })}{' '}
                      →{' '}
                      {formatMoney(earlyPreview.data.revised_settlement.payments_minor, currency, {
                        locale,
                      })}
                    </p>
                    <p>
                      Outstanding:{' '}
                      {formatMoney(
                        earlyPreview.data.original_settlement.outstanding_minor,
                        currency,
                        { locale },
                      )}{' '}
                      →{' '}
                      {formatMoney(
                        earlyPreview.data.revised_settlement.outstanding_minor,
                        currency,
                        { locale },
                      )}
                    </p>
                    <p>
                      Available customer credit:{' '}
                      {formatMoney(
                        earlyPreview.data.original_settlement.available_customer_credit_minor,
                        currency,
                        { locale },
                      )}{' '}
                      →{' '}
                      {formatMoney(
                        earlyPreview.data.revised_settlement.available_customer_credit_minor,
                        currency,
                        { locale },
                      )}
                    </p>
                    {earlyPreview.data.invoice_guidance ? (
                      <p className="mt-1 text-ink-subtle">{earlyPreview.data.invoice_guidance}</p>
                    ) : null}
                    {earlyPreview.data.current_invoice ? (
                      <p className="mt-1 text-ink-subtle">
                        Current issued invoice: {earlyPreview.data.current_invoice.document_number}.
                      </p>
                    ) : null}
                    {earlyPreview.data.deposit_position ? (
                      <p className="mt-1 text-ink-subtle">
                        Deposit held separately:{' '}
                        {formatMoney(
                          Number(earlyPreview.data.deposit_position.held_minor ?? 0),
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
