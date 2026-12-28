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
import { formatDate } from '@/lib/datetime/format'
import { formatMoney, parseMoneyToMinor } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'
import type { VehicleDisposalMethod, VehicleDisposalRow } from '@/types/database'

import { useDisposeVehicle, useReverseVehicleDisposal } from '../queries'

/**
 * A vehicle leaving the fleet, and coming back if somebody recorded the wrong
 * car.
 *
 * WHY THIS REPLACED "ARCHIVE". Archiving hid a vehicle and recorded nothing
 * about why it was gone. A fleet that cannot say whether a car was sold,
 * written off or handed back to a lessor cannot answer the only questions
 * anybody asks about a retired vehicle: what happened to it, and what did we
 * get for it.
 *
 * WHAT IT DOES NOT CLAIM. The proceeds are a fact the agency records. They are
 * not posted anywhere — not to the ledger, not as an expense, not as income —
 * and nothing here applies depreciation or produces a gain or a loss. The
 * report compares proceeds with what the vehicle cost to acquire and labels
 * the difference as exactly that. An agency's accounts are its accountant's
 * work, and a rental system that guessed at them would be putting
 * authoritative-looking figures in front of an owner who would be right to
 * trust them and wrong to.
 */

export const DISPOSAL_METHODS: ReadonlyArray<{
  readonly value: VehicleDisposalMethod
  readonly label: string
  readonly hint: string
}> = [
  { value: 'sold', label: 'Sold', hint: 'Sold to a buyer, a dealer or at auction.' },
  {
    value: 'written_off',
    label: 'Written off',
    hint: 'Damaged beyond repair or stolen and not recovered.',
  },
  {
    value: 'returned_to_lessor',
    label: 'Returned to the lessor',
    hint: 'A leased vehicle handed back at the end of its term.',
  },
  { value: 'scrapped', label: 'Scrapped', hint: 'Broken up or disposed of for scrap value.' },
  { value: 'other', label: 'Something else', hint: 'Say what happened in the notes.' },
]

export function disposalMethodLabel(method: VehicleDisposalMethod): string {
  return DISPOSAL_METHODS.find((entry) => entry.value === method)?.label ?? 'Retired'
}

export interface VehicleRetirementProps {
  readonly vehicleId: string
  readonly isArchived: boolean
  readonly archivedAt: string | null
  readonly currency: string
  readonly locale: string
  readonly timeZone: string
  /** Retiring a vehicle is an administrator's decision, as the database says. */
  readonly canRetire: boolean
  readonly disposals: readonly VehicleDisposalRow[]
  readonly disposalsLoading: boolean
  /** Opened from the page's own menu, and closed back to it. */
  readonly isRetiring: boolean
  readonly onRetiringChange: (open: boolean) => void
}

export function VehicleRetirement({
  vehicleId,
  isArchived,
  archivedAt,
  currency,
  locale,
  timeZone,
  canRetire,
  disposals,
  disposalsLoading,
  isRetiring,
  onRetiringChange,
}: VehicleRetirementProps) {
  const toast = useToast()
  const dispose = useDisposeVehicle(vehicleId)
  const reverse = useReverseVehicleDisposal(vehicleId)

  const [method, setMethod] = useState<VehicleDisposalMethod>('sold')
  const [disposedOn, setDisposedOn] = useState(() => new Date().toISOString().slice(0, 10))
  const [proceeds, setProceeds] = useState('')
  const [counterparty, setCounterparty] = useState('')
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  const [isReversing, setIsReversing] = useState(false)
  const [reversalReason, setReversalReason] = useState('')

  const live = disposals.find((row) => row.reversed_at === null) ?? null
  const history = disposals.filter((row) => row.reversed_at !== null)

  const closeRetire = () => {
    onRetiringChange(false)
    setFormError(null)
  }

  const submitRetire = async () => {
    if (disposedOn === '') {
      setFormError('Record the date the vehicle left the fleet.')
      return
    }
    let proceedsMinor: number | null = null
    const typed = proceeds.trim()
    if (typed !== '') {
      const parsed = parseMoneyToMinor(typed, currency)
      if (parsed === null || parsed < 0) {
        setFormError(`Enter what the vehicle fetched in ${currency}, or leave it empty.`)
        return
      }
      proceedsMinor = parsed
    }

    setFormError(null)
    try {
      await dispose.mutateAsync({
        method,
        disposedOn,
        proceedsMinor,
        proceedsCurrency: proceedsMinor === null ? null : currency,
        counterparty: counterparty.trim() || null,
        reference: reference.trim() || null,
        notes: notes.trim() || null,
      })
      toast.success('Vehicle retired from the fleet')
      closeRetire()
    } catch (cause) {
      setFormError(toErrorMessage(cause))
    }
  }

  const submitReversal = async () => {
    if (reversalReason.trim() === '') {
      setFormError('Say why this vehicle is coming back.')
      return
    }
    setFormError(null)
    try {
      await reverse.mutateAsync(reversalReason.trim())
      toast.success('Vehicle returned to the fleet')
      setIsReversing(false)
      setReversalReason('')
    } catch (cause) {
      setFormError(toErrorMessage(cause))
    }
  }

  const money = (minor: number) => formatMoney(minor, currency, { locale })
  const day = (iso: string) => formatDate(new Date(iso), { locale, timeZone })

  return (
    <>
      {isArchived ? (
        <Alert
          tone="info"
          title={
            live
              ? `This vehicle left the fleet: ${disposalMethodLabel(live.method)}`
              : 'This vehicle is retired'
          }
          actions={
            canRetire && live ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setFormError(null)
                  setIsReversing(true)
                }}
              >
                Bring it back
              </Button>
            ) : null
          }
        >
          {disposalsLoading ? (
            <p>Reading what happened to this vehicle…</p>
          ) : live ? (
            <div className="space-y-1">
              <p>
                {day(live.disposed_on)}
                {live.counterparty ? ` · ${live.counterparty}` : ''}
                {live.reference ? ` · ${live.reference}` : ''}
              </p>
              <p>
                {live.proceeds_minor === null
                  ? 'No proceeds were recorded.'
                  : `Proceeds ${formatMoney(live.proceeds_minor, live.proceeds_currency ?? currency, { locale })}.`}{' '}
                Recorded as a fact about the vehicle: nothing has been posted to the accounts, and
                no gain or loss has been calculated.
              </p>
              {live.notes ? <p className="whitespace-pre-wrap">{live.notes}</p> : null}
            </div>
          ) : (
            <p>
              It is kept for its contract and expense history but cannot be booked.
              {archivedAt ? ` Retired ${day(archivedAt)}.` : ''} How it left the fleet was not
              recorded — this vehicle was retired before that could be.
            </p>
          )}
        </Alert>
      ) : null}

      {history.length > 0 ? (
        <Alert tone="caution" title="This vehicle has been retired before">
          <ul className="space-y-1">
            {history.map((row) => (
              <li key={row.id}>
                {disposalMethodLabel(row.method)} on {day(row.disposed_on)}, reversed
                {row.reversed_at ? ` ${day(row.reversed_at)}` : ''}
                {row.reversal_reason ? `: ${row.reversal_reason}` : ''}
              </li>
            ))}
          </ul>
        </Alert>
      ) : null}

      {/* Retire */}
      <Dialog open={isRetiring} onOpenChange={(open) => (open ? undefined : closeRetire())}>
        <DialogContent
          title="Retire this vehicle from the fleet"
          description="Every contract, payment and expense that references it stays exactly as it is."
        >
          <div className="space-y-4">
            <Field label="What happened to it?" required>
              <Select
                value={method}
                onChange={(event) => setMethod(event.target.value as VehicleDisposalMethod)}
                options={DISPOSAL_METHODS.map((entry) => ({
                  value: entry.value,
                  label: entry.label,
                }))}
              />
            </Field>
            <p className="text-ink-subtle text-[0.75rem]">
              {DISPOSAL_METHODS.find((entry) => entry.value === method)?.hint}
            </p>

            <Field label="Date it left the fleet" required>
              <Input
                type="date"
                value={disposedOn}
                onChange={(event) => setDisposedOn(event.target.value)}
              />
            </Field>

            <Field
              label={`Proceeds (${currency})`}
              hint="What the agency received, if anything. Leave it empty if nobody has recorded a figure — that is different from nothing, and both are kept as what they are."
            >
              <Input
                value={proceeds}
                inputMode="decimal"
                onChange={(event) => setProceeds(event.target.value)}
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Who took it" hint="The buyer, the insurer or the lessor.">
                <Input
                  value={counterparty}
                  maxLength={160}
                  onChange={(event) => setCounterparty(event.target.value)}
                />
              </Field>
              <Field label="Reference" hint="An invoice, a claim or a collection note.">
                <Input
                  value={reference}
                  maxLength={120}
                  onChange={(event) => setReference(event.target.value)}
                />
              </Field>
            </div>

            <Field label="Notes">
              <Textarea
                rows={3}
                value={notes}
                maxLength={2000}
                onChange={(event) => setNotes(event.target.value)}
              />
            </Field>

            <Alert tone="info" title="This changes no accounts">
              Recording a disposal posts nothing to the ledger and calculates no gain or loss. The
              report shows the proceeds beside what the vehicle cost to acquire; how that is treated
              in your books is your accountant&rsquo;s decision, not Pevvy&rsquo;s.
            </Alert>

            {formError ? (
              <Alert tone="critical" title="The vehicle was not retired">
                {formError}
              </Alert>
            ) : null}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={closeRetire}>
                Keep it in the fleet
              </Button>
              <Button isLoading={dispose.isPending} onClick={() => void submitRetire()}>
                Retire this vehicle
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Bring it back */}
      <Dialog
        open={isReversing}
        onOpenChange={(open) => (open ? undefined : setIsReversing(false))}
      >
        <DialogContent
          title="Bring this vehicle back into the fleet"
          description="The disposal is kept, marked as reversed, with the reason. Nothing is deleted."
        >
          <div className="space-y-4">
            {live ? (
              <p className="text-ink-muted text-[0.8125rem]">
                {disposalMethodLabel(live.method)} on {day(live.disposed_on)}
                {live.proceeds_minor === null ? '' : `, proceeds ${money(live.proceeds_minor)}`}.
              </p>
            ) : null}
            <Field label="Why is it coming back?" required>
              <Textarea
                rows={3}
                value={reversalReason}
                onChange={(event) => setReversalReason(event.target.value)}
                placeholder="Recorded against the wrong car; the Panda was the one sold."
              />
            </Field>
            {formError ? (
              <Alert tone="critical" title="The disposal was not reversed">
                {formError}
              </Alert>
            ) : null}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={() => setIsReversing(false)}>
                Leave it retired
              </Button>
              <Button isLoading={reverse.isPending} onClick={() => void submitReversal()}>
                Bring it back
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
