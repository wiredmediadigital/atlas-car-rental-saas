import { Ban, Plus, ShieldCheck, Undo2, Wallet } from 'lucide-react'
import { useMemo, useState } from 'react'

import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  useToast,
} from '@/components/ui'
import { formatDateTime } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'
import { cn } from '@/lib/utils/cn'
import type { Payment } from '@/types/database'

import {
  groupLedger,
  voidBlockedReason,
  NO_ALLOCATION_POSITION,
  type TransferEntry,
} from '../ledger'
import {
  useRentalAllocationPosition,
  useRentalPayments,
  useReverseDepositApplication,
  useVoidPayment,
} from '../queries'
import { PAYMENT_METHOD_LABELS } from '../schemas'

const NO_PAYMENTS: readonly Payment[] = []

export interface PaymentsPanelProps {
  rentalId: string
  currency: string
  locale: string
  timeZone: string
  canRecord: boolean
  canVoid: boolean
  onRecordCharge: () => void
  /** @deprecated The deposit actions moved to the Security Deposit panel. */
  onTakeDeposit?: () => void
  /** @deprecated The deposit actions moved to the Security Deposit panel. */
  onRefundDeposit?: () => void
  onRefund: () => void
  onKeepOnAccount: () => void
  /**
   * A cancelled booking has no hire left to pay for. It can still settle a
   * cancellation fee and still has to give back anything taken above one, so
   * the controls narrow rather than disappear -- which is what they used to do,
   * leaving no way to refund a customer at all.
   */
  isCancelled: boolean
  depositHeldMinor: number
  depositAgreedMinor: number
  balanceDueMinor: number
  /**
   * Whether the signed-in user may reverse a deposit deduction. The database
   * asks for manager; this only decides whether the control is drawn.
   */
  canReverseDeduction?: boolean
}

/**
 * Money on this contract.
 *
 * Deposits are listed alongside payments but are never mixed into what the
 * customer has paid — a deposit reduces nothing they owe. Nothing is deleted
 * either: a mistaken entry is voided, stays visible with its reason, and stops
 * counting everywhere at once.
 */
export function PaymentsPanel({
  rentalId,
  currency,
  locale,
  timeZone,
  canRecord,
  canVoid,
  onRecordCharge,
  onRefund,
  onKeepOnAccount,
  isCancelled,
  depositHeldMinor,
  depositAgreedMinor,
  balanceDueMinor,
  canReverseDeduction = false,
}: PaymentsPanelProps) {
  const toast = useToast()
  const paymentsQuery = useRentalPayments(rentalId)
  const allocationQuery = useRentalAllocationPosition(rentalId)
  const voidPayment = useVoidPayment()
  const reverseDeduction = useReverseDepositApplication(rentalId)
  const [voiding, setVoiding] = useState<Payment | null>(null)
  const [reversing, setReversing] = useState<TransferEntry | null>(null)
  const [reason, setReason] = useState('')

  // A stable empty array: `?? []` makes a new one every render, so the memo
  // below would rebuild the list each time and never be a memo at all.
  const payments = paymentsQuery.data ?? NO_PAYMENTS
  const entries = useMemo(() => groupLedger(payments), [payments])

  /*
   * Money allocated to this booking from the customer's account is not the
   * booking's to void: the database refuses it, because voiding one leg of an
   * allocation leaves the money off the account, off the booking and still
   * recorded as allocated. The control is withheld and the reason given, the
   * same way the deposit pair above is treated.
   */
  const allocation = allocationQuery.data ?? NO_ALLOCATION_POSITION

  const confirmVoid = async () => {
    if (!voiding) return
    try {
      await voidPayment.mutateAsync({ paymentId: voiding.id, reason: reason.trim() || null })
      toast.success('Payment voided', 'It stays on the record and counts nowhere.')
      setVoiding(null)
      setReason('')
    } catch (error) {
      toast.error('Could not void this payment', toErrorMessage(error))
    }
  }

  const confirmReversal = async () => {
    if (!reversing) return
    try {
      await reverseDeduction.mutateAsync({
        transferId: reversing.transferId,
        reason: reason.trim() || undefined,
      })
      toast.success(
        'Deduction reversed',
        'The money is back on the deposit and the charge is owed again.',
      )
      setReversing(null)
      setReason('')
    } catch (error) {
      toast.error('Could not reverse this deduction', toErrorMessage(error))
    }
  }

  /** Taken, and no longer charged for: what the customer is owed back. */
  const refundableMinor = Math.max(-balanceDueMinor, 0)

  return (
    <Card>
      <CardHeader
        title="Money"
        description="Payments for the hire. The deposit is shown above: it is held, not earned, and money applied from it settles a charge without the customer paying again."
        actions={
          canRecord ? (
            <div className="flex flex-wrap items-center gap-2">
              {/*
                The deposit actions used to live here as an either/or: the
                moment ANY deposit was held, "Take deposit" was replaced by
                "Return deposit". A deposit collected in two parts therefore
                had no route to its second part, which is the defect owner
                acceptance scenario 2 found.

                They now live on the Security Deposit panel, which holds the
                authoritative figures and can tell "still to collect" apart
                from "currently held". This section keeps to the hire.
              */}

              {refundableMinor > 0 ? (
                <>
                  <Button variant="secondary" size="sm" leadingIcon={<Undo2 />} onClick={onRefund}>
                    Refund {formatMoney(refundableMinor, currency, { locale })}
                  </Button>
                  {/* The same money, going the other way: onto the customer's
                      account instead of out of the till. */}
                  <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={<Wallet />}
                    onClick={onKeepOnAccount}
                  >
                    Keep on account
                  </Button>
                </>
              ) : null}

              {/* On a cancelled booking there is nothing to pay for unless a
                  cancellation fee was kept, and that shows up as owed. */}
              {!isCancelled || balanceDueMinor > 0 ? (
                <Button variant="primary" size="sm" leadingIcon={<Plus />} onClick={onRecordCharge}>
                  Record payment
                </Button>
              ) : null}
            </div>
          ) : null
        }
      />

      <CardBody className="space-y-4">
        <dl className="grid gap-3 sm:grid-cols-3">
          <Figure
            label="Still owed"
            value={formatMoney(Math.max(balanceDueMinor, 0), currency, { locale })}
            tone={balanceDueMinor > 0 ? 'text-ink' : 'text-positive-700'}
          />
          <Figure
            label="Deposit still held"
            value={formatMoney(depositHeldMinor, currency, { locale })}
            tone="text-ink"
          />
          <Figure
            label="Deposit agreed"
            value={formatMoney(depositAgreedMinor, currency, { locale })}
            tone="text-ink-muted"
          />
        </dl>

        {payments.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title="Nothing recorded yet"
            description="Payments and deposits taken against this contract will be listed here."
          />
        ) : (
          <ul className="divide-line divide-y">
            {entries.map((entry) => {
              /*
               * A deposit deduction is ONE event shown once, not two postings
               * shown separately. Its two rows are equal and opposite, so
               * listing both reads as money arriving that never arrived, and
               * the Void button each half used to carry could only ever be
               * refused -- the database reverses a deduction whole or not at
               * all.
               */
              if (entry.kind === 'transfer') {
                return (
                  <li
                    key={entry.id}
                    className={cn(
                      'flex flex-wrap items-center gap-3 py-2.5',
                      entry.isVoided && 'opacity-60',
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-ink flex flex-wrap items-center gap-1.5 text-[0.8125rem]">
                        <span data-numeric="" className={cn(entry.isVoided && 'line-through')}>
                          {formatMoney(entry.amountMinor, entry.currency, { locale })}
                        </span>
                        <Badge tone="info">Internal transfer</Badge>
                        {entry.isVoided ? <Badge tone="critical">Reversed</Badge> : null}
                      </p>
                      <p className="text-ink-subtle mt-0.5 text-[0.75rem]">
                        Deposit applied to a charge ·{' '}
                        {formatDateTime(new Date(entry.at), { locale, timeZone })}
                        {entry.reference ? ` · ${entry.reference}` : ''}
                      </p>
                      <p className="text-ink-subtle mt-0.5 text-[0.75rem]">
                        No money changed hands: it came off the deposit and settled the charge.
                      </p>
                      {entry.isVoided && entry.voidReason ? (
                        <p className="text-ink-subtle mt-0.5 text-[0.75rem] italic">
                          {entry.voidReason}
                        </p>
                      ) : null}
                    </div>

                    {canReverseDeduction && !entry.isVoided ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        leadingIcon={<Undo2 />}
                        onClick={() => setReversing(entry)}
                      >
                        Reverse deduction
                      </Button>
                    ) : null}
                  </li>
                )
              }

              const payment = entry.payment
              const isVoided = payment.voided_at !== null
              const isOut = payment.direction === 'outbound'
              const blockedReason = isVoided
                ? null
                : voidBlockedReason(payment, payments, allocation)

              return (
                <li
                  key={payment.id}
                  className={cn(
                    'flex flex-wrap items-center gap-3 py-2.5',
                    isVoided && 'opacity-60',
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-ink flex flex-wrap items-center gap-1.5 text-[0.8125rem]">
                      <span data-numeric="" className={cn(isVoided && 'line-through')}>
                        {isOut ? '−' : ''}
                        {formatMoney(payment.amount_minor, payment.currency, { locale })}
                      </span>
                      {payment.purpose === 'deposit' ? (
                        <Badge tone="info">Deposit</Badge>
                      ) : (
                        <Badge tone="neutral">Rental</Badge>
                      )}
                      {isVoided ? <Badge tone="critical">Voided</Badge> : null}
                    </p>
                    <p className="text-ink-subtle mt-0.5 text-[0.75rem]">
                      {PAYMENT_METHOD_LABELS[payment.method]} ·{' '}
                      {formatDateTime(new Date(payment.paid_at), { locale, timeZone })}
                      {payment.reference ? ` · ${payment.reference}` : ''}
                    </p>
                    {isVoided && payment.void_reason ? (
                      <p className="text-ink-subtle mt-0.5 text-[0.75rem] italic">
                        {payment.void_reason}
                      </p>
                    ) : null}
                    {canVoid && blockedReason !== null ? (
                      <p className="text-ink-subtle mt-0.5 text-[0.75rem]">{blockedReason}</p>
                    ) : null}
                  </div>

                  {canVoid && !isVoided && blockedReason === null ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      leadingIcon={<Ban />}
                      onClick={() => setVoiding(payment)}
                    >
                      Void
                    </Button>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
      </CardBody>

      <ConfirmDialog
        open={voiding !== null}
        onOpenChange={(open) => {
          if (!open) {
            setVoiding(null)
            setReason('')
          }
        }}
        title="Void this payment"
        description="Voiding says the payment never happened — it was entered in error. The entry stays on the record, marked, and stops counting, so the customer owes the money again."
        confirmLabel="Void payment"
        isPending={voidPayment.isPending}
        onConfirm={() => void confirmVoid()}
      >
        {/*
         * The distinction that sends people down the wrong path. Somebody
         * looking for "give this money back" finds Void first, because it is
         * the control sitting on the payment itself -- and voiding a payment
         * that really was received leaves the agency holding money the system
         * believes it never took.
         */}
        <Alert tone="caution" title="Did you receive this money?">
          If you did, this is the wrong action: voiding will say you never took it, and the customer
          will owe it again.
          {refundableMinor > 0
            ? ` To give back what is owed to them, close this and use Refund ${formatMoney(refundableMinor, currency, { locale })} instead.`
            : ' To give money back, reduce what the booking charges and then refund it.'}
        </Alert>

        <Field label="Why" hint="Kept with the entry so the reason survives the correction.">
          <Input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={500}
            placeholder="Entered twice"
          />
        </Field>
      </ConfirmDialog>

      {/*
        Reversing a deduction, which is a different act from voiding a payment
        and so is a different dialog. Both legs go together -- that is what the
        database enforces, and saying so here is the difference between an
        operator understanding the result and being surprised by it.
      */}
      <ConfirmDialog
        open={reversing !== null}
        onOpenChange={(open) => {
          if (!open) {
            setReversing(null)
            setReason('')
          }
        }}
        title="Reverse this deposit deduction"
        description="Both sides go back together: the money returns to the deposit, and the charge it settled is owed again. Nothing is deleted — the reversal is recorded."
        confirmLabel="Reverse deduction"
        isPending={reverseDeduction.isPending}
        onConfirm={() => void confirmReversal()}
      >
        <Alert tone="info" title="The customer is not refunded by this">
          {reversing
            ? `${formatMoney(reversing.amountMinor, reversing.currency, { locale })} goes back onto the deposit the agency is holding. To return money to the customer, authorize a release from the Security Deposit panel and then record the payment against it.`
            : null}
        </Alert>

        <Field label="Why" hint="Kept with both entries so the reason survives the correction.">
          <Input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={500}
            placeholder="Applied to the wrong charge"
          />
        </Field>
      </ConfirmDialog>
    </Card>
  )
}

function Figure({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="border-line rounded-md border px-3 py-2">
      <dt className="text-ink-subtle text-[0.75rem]">{label}</dt>
      <dd data-numeric="" className={cn('mt-0.5 text-[0.9375rem] font-semibold', tone)}>
        {value}
      </dd>
    </div>
  )
}
