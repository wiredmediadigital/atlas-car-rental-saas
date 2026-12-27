import { useMemo, useState } from 'react'

import { Alert, Button, Dialog, DialogContent, Field, Input, useToast } from '@/components/ui'
import { formatDateTime } from '@/lib/datetime/format'
import { fromDateTimeLocalValue, toDateTimeLocalValue } from '@/lib/datetime/timezone'
import { formatMoney, minorToDecimalString, parseMoneyToMinor } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'

import { billableDays } from '../pricing'
import { describeProtectionDecision } from '../protection-decision'
import { useExtendRental, usePeriodConflicts, useRentalExtensionPreview } from '../queries'

export interface ExtendDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  rentalId: string
  vehicleId: string
  currentEndsAt: string
  startsAt: string
  dailyRateMinor: number
  currency: string
  locale: string
  timeZone: string
}

/**
 * Keeping a vehicle out longer.
 *
 * The extra days and their charge are one action, because they are one event.
 * Recording the new return date without the money, or the money without the
 * date, is how a contract ends up saying two different things.
 *
 * The suggested charge is the daily rate times the extra days — a starting
 * point the desk can overwrite, not a rule.
 */
export function ExtendDialog({
  open,
  onOpenChange,
  rentalId,
  vehicleId,
  currentEndsAt,
  startsAt,
  dailyRateMinor,
  currency,
  locale,
  timeZone,
}: ExtendDialogProps) {
  const toast = useToast()
  const extend = useExtendRental(rentalId)

  const [newEndsAtLocal, setNewEndsAtLocal] = useState(() =>
    toDateTimeLocalValue(new Date(Date.parse(currentEndsAt) + 24 * 60 * 60 * 1000), timeZone),
  )
  const [charge, setCharge] = useState('')
  const [hasTouchedCharge, setHasTouchedCharge] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const newEndsAt = useMemo(
    () => fromDateTimeLocalValue(newEndsAtLocal, timeZone),
    [newEndsAtLocal, timeZone],
  )

  const isLater = Boolean(newEndsAt && newEndsAt.getTime() > Date.parse(currentEndsAt))

  // Extra days are the difference between the whole hire before and after, so a
  // contract extended twice never gains or loses a day to rounding.
  const additionalDays = useMemo(() => {
    if (!newEndsAt || !isLater) return 0
    const before = billableDays(new Date(startsAt), new Date(currentEndsAt))
    const after = billableDays(new Date(startsAt), newEndsAt)
    return Math.max(0, after - before)
  }, [newEndsAt, isLater, startsAt, currentEndsAt])

  const suggested = additionalDays * dailyRateMinor
  if (!hasTouchedCharge && suggested > 0 && charge !== minorToDecimalString(suggested, currency)) {
    setCharge(minorToDecimalString(suggested, currency))
  }

  const conflictsQuery = usePeriodConflicts(
    open ? vehicleId : null,
    currentEndsAt,
    isLater && newEndsAt ? newEndsAt.toISOString() : null,
    rentalId,
  )
  const conflicts = conflictsQuery.data ?? []
  const chargeMinorForPreview = parseMoneyToMinor(charge || '0', currency)
  const extensionDescription =
    additionalDays > 0
      ? `Extension — ${additionalDays} ${additionalDays === 1 ? 'day' : 'days'}`
      : 'Extension'
  const previewQuery = useRentalExtensionPreview({
    rentalId,
    newEndsAt: isLater && newEndsAt ? newEndsAt.toISOString() : null,
    chargeMinor: chargeMinorForPreview,
    description: extensionDescription,
    enabled: open && isLater && conflicts.length === 0,
  })

  const submit = async () => {
    if (!newEndsAt || !isLater) {
      setError('The new return has to be later than the current one.')
      return
    }

    const chargeMinor = parseMoneyToMinor(charge || '0', currency)
    if (chargeMinor === null || chargeMinor < 0) {
      setError('Enter the extension charge as a number.')
      return
    }

    setError(null)

    try {
      const preview = previewQuery.isError ? undefined : previewQuery.data
      if (!preview?.quote_id) {
        setError(
          'The current extension price could not be confirmed. Review the preview and try again.',
        )
        return
      }
      await extend.mutateAsync({
        newEndsAt: newEndsAt.toISOString(),
        chargeMinor,
        description: extensionDescription,
        additionalDays: Math.max(additionalDays, 1),
        quoteId: preview.quote_id,
      })
      toast.success(
        'Rental extended',
        `Now due back ${formatDateTime(newEndsAt, { locale, timeZone })}.`,
      )
      onOpenChange(false)
    } catch (failure) {
      toast.error('Could not extend this rental', toErrorMessage(failure))
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Extend this rental"
        description={`Currently due back ${formatDateTime(new Date(currentEndsAt), { locale, timeZone })}.`}
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={extend.isPending}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => void submit()}
              isLoading={extend.isPending}
              disabled={
                conflicts.length > 0 ||
                previewQuery.isError ||
                previewQuery.isFetching ||
                !previewQuery.data?.quote_id
              }
            >
              Extend
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="New return" required {...(error ? { error } : {})}>
            <Input
              type="datetime-local"
              value={newEndsAtLocal}
              onChange={(event) => setNewEndsAtLocal(event.target.value)}
            />
          </Field>

          <Field
            label="Extra charge"
            hint={
              suggested > 0
                ? `${additionalDays} more ${additionalDays === 1 ? 'day' : 'days'} at ${formatMoney(dailyRateMinor, currency, { locale })} suggests ${formatMoney(suggested, currency, { locale })}.`
                : 'Leave at zero to extend without charging.'
            }
          >
            <Input
              value={charge}
              inputMode="decimal"
              onChange={(event) => {
                setHasTouchedCharge(true)
                setCharge(event.target.value)
              }}
            />
          </Field>

          {conflicts.length > 0 ? (
            <Alert tone="critical" title="Another contract needs this vehicle">
              {conflicts.map((conflict) => (
                <p key={conflict.rental_id}>
                  {conflict.reference} holds it from{' '}
                  {formatDateTime(new Date(conflict.starts_at), { locale, timeZone })}. Move that
                  booking or offer this customer a different vehicle.
                </p>
              ))}
            </Alert>
          ) : null}
          {previewQuery.isError ? (
            <Alert tone="critical" title="Extension preview unavailable">
              {toErrorMessage(previewQuery.error)} Refresh the date or try again before confirming.
            </Alert>
          ) : null}
          {!previewQuery.isError && previewQuery.data ? (
            <section
              className="rounded-md border border-border p-3"
              aria-label="Extension financial preview"
            >
              <h3 className="text-sm font-semibold">Extension financial preview</h3>
              {/*
                What happens to the customer's cover over the extra days.

                An extension used to show a continuing protection charge as
                "<name> — extension", a line indistinguishable from a child
                seat, and said nothing at all about cover when there was none to
                charge for. Both are answers the desk is asked for at the
                counter. The decision is the one recorded at hand-over; an
                extension does not re-ask it, and nothing here lets it be
                changed in passing.
              */}
              <p className="mt-2 text-sm" data-testid="extension-protection">
                Vehicle protection:{' '}
                {describeProtectionDecision(previewQuery.data.protection_decision)}
                {previewQuery.data.protection_decision === 'accepted'
                  ? '. It continues across the extra days at the agreed daily rate, charged below.'
                  : previewQuery.data.protection_decision === 'not_recorded'
                    ? '. Nothing was recorded at hand-over, so this extension adds no cover.'
                    : '. This extension does not add cover.'}
              </p>
              <dl className="mt-2 space-y-1 text-sm">
                <div className="flex justify-between gap-3">
                  <dt>Additional hire</dt>
                  <dd>
                    {formatMoney(previewQuery.data.additional_hire_minor, currency, { locale })}
                  </dd>
                </div>
                {previewQuery.data.additional_products.map((product) => (
                  <div className="space-y-1" key={product.line_id}>
                    <div className="flex justify-between gap-3">
                      <dt>
                        {product.description}
                        {product.lifecycle_class === 'full_duration_protection' ? (
                          <span className="text-ink-subtle"> · Vehicle protection</span>
                        ) : null}
                      </dt>
                      <dd>{formatMoney(product.amount_minor, currency, { locale })}</dd>
                    </div>
                    <p className="text-ink-subtle">
                      {product.pricing_basis === 'per_day'
                        ? `${product.billable_days} days × ${formatMoney(product.unit_price_minor, currency, { locale })}`
                        : product.pricing_basis === 'per_unit'
                          ? `${product.quantity} units × ${formatMoney(product.unit_price_minor, currency, { locale })}`
                          : `Once per rental at ${formatMoney(product.unit_price_minor, currency, { locale })}`}
                    </p>
                    {product.taxes.map((tax) => (
                      <div
                        className="flex justify-between gap-3 text-ink-subtle"
                        key={`${product.line_id}-${tax.display_name}`}
                      >
                        <dt>{tax.display_name}</dt>
                        <dd>{formatMoney(tax.tax_minor, currency, { locale })}</dd>
                      </div>
                    ))}
                  </div>
                ))}
                <div className="flex justify-between gap-3">
                  <dt>Additional tax</dt>
                  <dd>
                    {formatMoney(
                      previewQuery.data.additional_tax_facts.total_tax_minor ?? 0,
                      currency,
                      { locale },
                    )}
                  </dd>
                </div>
                {(previewQuery.data.additional_tax_facts.components ?? []).map((tax) => (
                  <div
                    className="flex justify-between gap-3"
                    key={`${tax.display_name}-${tax.rate_ppm}`}
                  >
                    <dt>{tax.display_name}</dt>
                    <dd>{formatMoney(tax.tax_minor, currency, { locale })}</dd>
                  </div>
                ))}
                <div className="flex justify-between gap-3 font-medium">
                  <dt>Total increase</dt>
                  <dd>
                    {formatMoney(previewQuery.data.additional_gross_minor, currency, { locale })}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 font-semibold">
                  <dt>Revised rental total</dt>
                  <dd>
                    {formatMoney(previewQuery.data.revised_total_minor, currency, { locale })}
                  </dd>
                </div>
              </dl>
            </section>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}
