import { useState } from 'react'

import { Alert, Button, Dialog, DialogContent, useToast } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'
import type { VehicleFleetEntry } from '@/types/database'

import { useIssueContract, useRepriceRental, useSubstituteVehicle } from '../queries'
import { VehiclePicker } from './VehiclePicker'

export interface SubstituteVehicleDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  rentalId: string
  currentVehicleLabel: string
  startsAt: string
  endsAt: string
  locale: string
  currency: string
  currentDailyRateMinor: number
  hasLiveContract: boolean
}

/**
 * Putting the customer in a different car.
 *
 * Only offered before collection: once somebody has driven away, the vehicle on
 * the contract is a fact rather than a plan, and swapping it would make the
 * hand-over record describe a car that was never handed over.
 *
 * The replacement's own availability is checked the same way a new booking's
 * is, so a substitution cannot create the double booking a fresh contract could
 * not.
 */
export function SubstituteVehicleDialog({
  open,
  onOpenChange,
  rentalId,
  currentVehicleLabel,
  startsAt,
  endsAt,
  locale,
  currency,
  currentDailyRateMinor,
  hasLiveContract,
}: SubstituteVehicleDialogProps) {
  const toast = useToast()
  const substitute = useSubstituteVehicle(rentalId)
  const reprice = useRepriceRental(rentalId)
  const issueContract = useIssueContract(rentalId)
  const [chosen, setChosen] = useState<VehicleFleetEntry | null>(null)
  const [pricingDecision, setPricingDecision] = useState<'keep' | 'reprice' | null>(null)
  const [amendContract, setAmendContract] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (!chosen || pricingDecision === null) return
    setError(null)
    let vehicleChanged = false

    try {
      await substitute.mutateAsync(chosen.vehicle_id)
      vehicleChanged = true
      if (pricingDecision === 'reprice') await reprice.mutateAsync()
      if (hasLiveContract && amendContract) await issueContract.mutateAsync('Vehicle changed')
      toast.success(
        'Vehicle changed',
        `${chosen.registration_plate} is now on this contract. ${pricingDecision === 'reprice' ? 'The base hire was repriced.' : 'The agreed hire price was kept.'}${hasLiveContract && !amendContract ? ' Issue an updated agreement from Documents when ready.' : ''}`,
      )
      onOpenChange(false)
      setChosen(null)
      setPricingDecision(null)
    } catch (error) {
      setError(
        vehicleChanged
          ? `The vehicle was changed, but the selected pricing or agreement step failed: ${toErrorMessage(error)}`
          : toErrorMessage(error),
      )
    }
  }

  const isPending = substitute.isPending || reprice.isPending || issueContract.isPending

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Change the vehicle"
        description={`${currentVehicleLabel} is on this contract now.`}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => void submit()}
              isLoading={isPending}
              disabled={!chosen || pricingDecision === null}
            >
              Move to this vehicle
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Alert tone="info" title="Your agreed price is protected">
            Choosing a different vehicle does not change the hire price unless you choose to reprice
            below.
          </Alert>

          <VehiclePicker
            from={startsAt}
            to={endsAt}
            selectedId={chosen?.vehicle_id ?? null}
            onSelect={(vehicle) => {
              setChosen(vehicle)
              setPricingDecision(null)
            }}
            locale={locale}
            excludeRentalId={rentalId}
          />

          {chosen ? (
            <div className="space-y-3">
              <dl className="border-line grid gap-2 rounded-md border p-3 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-ink-subtle">Current agreed hire rate</dt>
                  <dd className="text-ink font-medium">
                    {formatMoney(currentDailyRateMinor, currency, { locale })} / day
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-subtle">Selected vehicle rate</dt>
                  <dd className="text-ink font-medium">
                    {formatMoney(chosen.daily_rate_minor, chosen.currency, { locale })} / day
                  </dd>
                </div>
              </dl>
              <fieldset className="border-line space-y-2 rounded-md border p-3">
                <legend className="text-ink px-1 text-xs font-medium">Base hire pricing</legend>
                <label className="text-ink flex items-start gap-2 text-xs">
                  <input
                    type="radio"
                    name={`vehicle-pricing-${rentalId}`}
                    checked={pricingDecision === 'keep'}
                    onChange={() => setPricingDecision('keep')}
                    className="accent-brand-600 mt-0.5 size-4 shrink-0"
                  />
                  <span>Keep the current agreed hire price</span>
                </label>
                <label className="text-ink flex items-start gap-2 text-xs">
                  <input
                    type="radio"
                    name={`vehicle-pricing-${rentalId}`}
                    checked={pricingDecision === 'reprice'}
                    onChange={() => setPricingDecision('reprice')}
                    className="accent-brand-600 mt-0.5 size-4 shrink-0"
                  />
                  <span>Reprice the base hire at the selected vehicle rate</span>
                </label>
              </fieldset>
            </div>
          ) : null}

          {hasLiveContract ? (
            <label className="text-ink flex items-start gap-2 text-xs">
              <input
                type="checkbox"
                checked={amendContract}
                onChange={(event) => setAmendContract(event.target.checked)}
                className="accent-brand-600 mt-0.5 size-4 shrink-0"
              />
              <span>Issue an updated agreement after the vehicle and pricing changes succeed</span>
            </label>
          ) : null}

          {error ? (
            <Alert tone="critical" title="The next step did not complete">
              {error}
            </Alert>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}
