import { useState } from 'react'

import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  Dialog,
  DialogContent,
  Field,
  Input,
  Textarea,
  useToast,
} from '@/components/ui'
import { formatMoney, parseMoneyToMinor } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'
import type { Rental } from '@/types/database'
import { TaxSelectionControl } from '@/features/taxes/components/TaxSelectionControl'

import { noShowFeeSummary } from '../exception-copy'
import { useCorrectReturnOdometer, useRecordNoShow } from '../queries'

/**
 * The two exceptions a booking can run into that the product had no honest
 * way to record.
 *
 * A NO-SHOW is not a cancellation. Both end with an empty car and a closed
 * booking, and an agency reviewing why its fleet sat idle cannot tell them
 * apart unless somebody records which it was. The money is the same
 * mechanism — whatever the policy keeps — because it is the same money.
 *
 * A CORRECTED RETURN READING is the harder one. The obvious implementation
 * overwrites the reading and recomputes the charge, which silently replaces a
 * figure the customer may already have been invoiced for and destroys the
 * evidence of what was first recorded. What actually happens: the previous
 * reading is preserved, the original charge is left standing, and the
 * difference is posted beside it. The invoice panel then says the document no
 * longer states the rental's position, which is how the desk learns it has
 * one to replace.
 *
 * Both are manager decisions, and the database says so too. These controls
 * are hidden rather than shown-and-refused: a button that exists only to
 * produce an error is worse than no button.
 */

export interface RentalExceptionsProps {
  readonly rental: Rental
  readonly canRecord: boolean
  readonly distanceUnit: string
}

export function RentalExceptions({ rental, canRecord, distanceUnit }: RentalExceptionsProps) {
  const toast = useToast()
  const noShow = useRecordNoShow(rental.id)
  const correct = useCorrectReturnOdometer(rental.id)

  const [openNoShow, setOpenNoShow] = useState(false)
  const [openCorrection, setOpenCorrection] = useState(false)
  const [fee, setFee] = useState('')
  const [taxIds, setTaxIds] = useState<readonly string[] | null>(null)
  const [noShowReason, setNoShowReason] = useState('')
  const [odometer, setOdometer] = useState('')
  const [correctionReason, setCorrectionReason] = useState('')

  const canNoShow = canRecord && rental.status === 'reserved' && rental.no_show_at === null
  const canCorrect = canRecord && rental.return_odometer !== null && rental.status !== 'cancelled'

  // Nothing to offer, so nothing to render. An empty card headed "Exceptions"
  // is furniture that asks the reader to work out why it is empty.
  if (!canNoShow && !canCorrect && rental.no_show_at === null) return null

  const feeMinor = fee.trim() === '' ? 0 : parseMoneyToMinor(fee, rental.currency)
  const feeUnreadable = feeMinor === null || feeMinor < 0

  const reading = odometer.trim() === '' ? null : Number(odometer)
  const readingProblem = (() => {
    if (reading === null || Number.isNaN(reading)) return 'Enter the correct reading.'
    if (!Number.isInteger(reading)) return 'A reading is a whole number.'
    if (reading === rental.return_odometer) return 'That is the reading already recorded.'
    if (rental.pickup_odometer !== null && reading < rental.pickup_odometer) {
      return `The reading at hand-over was ${rental.pickup_odometer} ${distanceUnit}.`
    }
    if (correctionReason.trim() === '') return 'Say why it is being changed.'
    return null
  })()

  const submitNoShow = async () => {
    if (feeUnreadable || (feeMinor > 0 && taxIds === null)) return
    try {
      await noShow.mutateAsync({
        feeMinor: feeMinor ?? 0,
        reason: noShowReason.trim() === '' ? null : noShowReason.trim(),
        taxIds: taxIds ?? [],
      })
      toast.success(
        'Recorded as a no-show',
        noShowFeeSummary(feeMinor ?? 0, rental.amount_paid_minor, rental.currency),
      )
      setOpenNoShow(false)
      setFee('')
      setNoShowReason('')
    } catch (error) {
      toast.error('Could not record that no-show', toErrorMessage(error))
    }
  }

  const submitCorrection = async () => {
    if (readingProblem !== null || reading === null) return
    try {
      const result = await correct.mutateAsync({
        returnOdometer: reading,
        reason: correctionReason.trim(),
        idempotencyKey: crypto.randomUUID(),
      })
      toast.success(
        'Reading corrected',
        result.amount_minor === 0
          ? 'The charge is unchanged.'
          : `${formatMoney(result.amount_minor, rental.currency)} posted as a correction.`,
      )
      setOpenCorrection(false)
      setOdometer('')
      setCorrectionReason('')
    } catch (error) {
      toast.error('Could not correct that reading', toErrorMessage(error))
    }
  }

  return (
    <Card>
      <CardHeader
        title="Exceptions"
        description="Things that went differently, recorded rather than worked around."
      />
      <CardBody className="space-y-3">
        {rental.no_show_at !== null ? (
          <Alert tone="caution" title="Recorded as a no-show">
            <>
              <p>
                The customer did not collect the vehicle. The booking was closed and the car
                released.
              </p>
              <p className="mt-2">
                {noShowFeeSummary(
                  rental.total_minor,
                  rental.amount_paid_minor,
                  rental.currency,
                  rental.balance_due_minor,
                )}
              </p>
            </>
          </Alert>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {canNoShow ? (
            <Button variant="secondary" size="sm" onClick={() => setOpenNoShow(true)}>
              Record a no-show
            </Button>
          ) : null}
          {canCorrect ? (
            <Button variant="secondary" size="sm" onClick={() => setOpenCorrection(true)}>
              Correct the return reading
            </Button>
          ) : null}
        </div>
      </CardBody>

      <Dialog open={openNoShow} onOpenChange={setOpenNoShow}>
        <DialogContent
          title="Record a no-show"
          description="The booking closes and the vehicle is released. Record the no-show fee separately from rental settlement."
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpenNoShow(false)}>
                Cancel
              </Button>
              <Button
                onClick={() => void submitNoShow()}
                disabled={feeUnreadable || (feeMinor > 0 && taxIds === null)}
                isLoading={noShow.isPending}
              >
                Record
              </Button>
            </div>
          }
        >
          <div className="space-y-4">
            <Field
              label="No-show fee"
              id="no-show-fee"
              hint="Leave it blank if no fee applies. Existing payment remains part of the rental settlement."
            >
              <Input
                inputMode="decimal"
                value={fee}
                onChange={(event) => setFee(event.target.value)}
                suffix={rental.currency}
              />
            </Field>

            <TaxSelectionControl
              selectedTaxIds={taxIds}
              onChange={setTaxIds}
              label="No-show fee taxes"
            />

            <Field label="What happened" id="no-show-reason" hint="Optional, and worth writing.">
              <Textarea
                value={noShowReason}
                onChange={(event) => setNoShowReason(event.target.value)}
                rows={2}
                maxLength={500}
                placeholder="Waited until 18:00; phone unanswered."
              />
            </Field>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={openCorrection} onOpenChange={setOpenCorrection}>
        <DialogContent
          title="Correct the return reading"
          description={`Recorded as ${rental.return_odometer} ${distanceUnit}.`}
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpenCorrection(false)}>
                Cancel
              </Button>
              <Button
                onClick={() => void submitCorrection()}
                disabled={readingProblem !== null}
                isLoading={correct.isPending}
              >
                Correct
              </Button>
            </div>
          }
        >
          <div className="space-y-4">
            <Alert tone="info" title="Nothing is overwritten">
              The reading that was recorded is kept, the original charge stays on the contract, and
              the difference is posted beside it. If an invoice has been issued it will need
              replacing, and the invoice panel will say so.
            </Alert>

            <Field label={`Correct reading (${distanceUnit})`} id="correction-odometer">
              <Input
                inputMode="numeric"
                value={odometer}
                onChange={(event) => setOdometer(event.target.value)}
              />
            </Field>

            <Field
              label="Why"
              id="correction-reason"
              hint="Whoever reads this in a year has only what you write here."
            >
              <Textarea
                value={correctionReason}
                onChange={(event) => setCorrectionReason(event.target.value)}
                rows={2}
                maxLength={500}
                placeholder="The desk read the trip meter, not the odometer."
              />
            </Field>

            {readingProblem !== null && odometer.trim() !== '' ? (
              <Alert tone="caution" title="Not yet">
                {readingProblem}
              </Alert>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
