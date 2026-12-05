import { Download, Search, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import { rentalDetailPath } from '@/app/routes/paths'
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Input,
  ListPagination,
  Select,
  Spinner,
  useToast,
  type BadgeTone,
} from '@/components/ui'
import { AllocatePaymentDialog } from '@/features/payments/components/AllocatePaymentDialog'
import { exportPaymentLedger } from '@/features/payments/export'
import { usePaymentLedger } from '@/features/payments/queries'
import type { AllocationFilter, PaymentDirectionFilter } from '@/features/payments/api'
import { downloadCsv, reportFilename } from '@/features/reports/csv'
import { useOrganization, usePermission } from '@/features/workspace/workspace-context'
import { formatDateTime } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'
import type { PaymentLedgerEntry } from '@/types/database'

/**
 * Every payment the agency has taken, and what is still looking for a home.
 *
 * The default filter is "still to assign" rather than everything, because
 * that is the list somebody is here to work through. Everything is one select
 * away, and voided entries are a deliberate opt-in: they belong on the record
 * and not in a working queue.
 */

const STATUS_TONE: Record<string, BadgeTone> = {
  void: 'critical',
  not_allocatable: 'neutral',
  unallocated: 'caution',
  part_allocated: 'caution',
  allocated: 'positive',
  spent_elsewhere: 'neutral',
  counted_elsewhere: 'neutral',
}

const STATUS_LABEL: Record<string, string> = {
  void: 'Void',
  not_allocatable: 'On a booking',
  unallocated: 'To assign',
  part_allocated: 'Part assigned',
  allocated: 'Assigned',
  spent_elsewhere: 'Money moved on',
  counted_elsewhere: 'Counted on another receipt',
}

/**
 * Why a received payment is offering nothing. Both of these are receipts an
 * agency can see and would otherwise have to guess about.
 *
 * `spent_elsewhere` (MP-022): the money left the account by a path that writes
 * no allocation row — applied to a booking, paid back out, moved.
 *
 * `counted_elsewhere` (MP-024): the money is still there, and is offered on an
 * earlier receipt. A reversal writes a fresh pair of legs rather than deleting
 * the original, so one balance can have several receipts pointing at it. Only
 * one of them carries the claim, or the list would offer the same money twice.
 */
const STATUS_NOTE: Record<string, string> = {
  spent_elsewhere: 'the money has since been applied, refunded or moved',
  counted_elsewhere: 'this balance is offered on an earlier receipt',
}

export function PaymentLedgerTab() {
  const toast = useToast()
  const organization = useOrganization()
  const canAllocate = usePermission('payments.create')

  const [search, setSearch] = useState('')
  const [direction, setDirection] = useState<PaymentDirectionFilter>('any')
  const [allocation, setAllocation] = useState<AllocationFilter>('outstanding')
  const [includeVoided, setIncludeVoided] = useState(false)
  const [page, setPage] = useState(1)
  const [allocating, setAllocating] = useState<PaymentLedgerEntry | null>(null)
  const [exporting, setExporting] = useState(false)

  const query = { search, direction, allocation, includeVoided, page }
  const ledger = usePaymentLedger(query)
  const rows = ledger.data?.rows ?? []

  const zone = { locale: organization.locale, timeZone: organization.time_zone }

  const download = async () => {
    setExporting(true)
    try {
      const result = await exportPaymentLedger(
        { organizationId: organization.id, search, direction, allocation, includeVoided },
        { agencyName: organization.name, generatedAt: new Date().toISOString() },
      )
      downloadCsv(reportFilename('payments', '', ''), result.csv)
      if (result.truncated) {
        toast.toast({
          tone: 'caution',
          title: 'Only part of the ledger',
          description:
            'The file holds the first rows of a larger result. Narrow the filters for the rest.',
        })
      }
    } catch (error) {
      toast.error('Could not build that export', toErrorMessage(error))
    } finally {
      setExporting(false)
    }
  }

  const reset = (apply: () => void) => {
    apply()
    setPage(1)
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="flex flex-wrap items-end gap-3">
          <Input
            value={search}
            onChange={(event) => reset(() => setSearch(event.target.value))}
            placeholder="Reference, customer or booking"
            prefix={<Search className="size-4" />}
            aria-label="Search payments"
          />
          <Select
            value={allocation}
            onChange={(event) => reset(() => setAllocation(event.target.value as AllocationFilter))}
            aria-label="What to show"
            options={[
              { value: 'outstanding', label: 'Still to assign' },
              { value: 'allocated', label: 'Assigned' },
              { value: 'not_allocatable', label: 'Against a booking' },
              { value: 'any', label: 'Everything' },
            ]}
          />
          <Select
            value={direction}
            onChange={(event) =>
              reset(() => setDirection(event.target.value as PaymentDirectionFilter))
            }
            aria-label="Direction"
            options={[
              { value: 'any', label: 'Received and refunded' },
              { value: 'inbound', label: 'Received' },
              { value: 'outbound', label: 'Refunded' },
            ]}
          />
          <Select
            value={includeVoided ? 'yes' : 'no'}
            onChange={(event) => reset(() => setIncludeVoided(event.target.value === 'yes'))}
            aria-label="Voided entries"
            options={[
              { value: 'no', label: 'Hide voided' },
              { value: 'yes', label: 'Include voided' },
            ]}
          />
          <Button
            variant="secondary"
            leadingIcon={<Download />}
            onClick={() => void download()}
            isLoading={exporting}
          >
            Export
          </Button>
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          {ledger.isPending ? <Spinner label="Loading payments" /> : null}

          {!ledger.isPending && rows.length === 0 ? (
            <EmptyState
              icon={Wallet}
              title="No payments match"
              description="Payments are recorded against a booking, or onto a customer's account from their record."
            />
          ) : null}

          <ul className="divide-line divide-y">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">
                      {formatMoney(row.amount_minor, row.currency)}
                    </span>
                    <Badge tone={STATUS_TONE[row.allocation_status] ?? 'neutral'}>
                      {STATUS_LABEL[row.allocation_status] ?? row.allocation_status}
                    </Badge>
                    {row.direction === 'outbound' ? <Badge tone="neutral">Refund</Badge> : null}
                    {row.deposit_transfer_id ? (
                      <Badge tone="neutral">Internal transfer</Badge>
                    ) : null}
                  </div>
                  <p className="text-ink-subtle text-sm">
                    {row.customer_name ?? 'No customer'} ·{' '}
                    {formatDateTime(new Date(row.paid_at), zone)}
                    {/*
                      What can actually be assigned, not what was never
                      allocated. For a receipt drawing on a shared customer
                      balance those are different figures, and showing the
                      larger one is how the same money came to be offered twice
                      (MP-024).
                    */}
                    {row.allocation_status === 'part_allocated'
                      ? ` · ${formatMoney(row.allocatable_minor, row.currency)} available to assign`
                      : ''}
                    {STATUS_NOTE[row.allocation_status]
                      ? ` · ${STATUS_NOTE[row.allocation_status]}`
                      : ''}
                    {row.reference ? ` · ${row.reference}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {row.rental_id ? (
                    <Link
                      to={rentalDetailPath(row.rental_id)}
                      className="text-sm underline underline-offset-2"
                    >
                      {row.rental_reference ?? 'Booking'}
                    </Link>
                  ) : null}
                  {/*
                    One figure decides this, and it is the same one the dialog
                    caps the amount at. `is_allocatable` is now a reading of
                    `allocatable_minor`, and `unallocated_minor` is a property
                    of the payment rather than of the balance — testing it here
                    would put an Assign button on money another receipt is
                    already offering.
                  */}
                  {canAllocate && row.allocatable_minor > 0 ? (
                    <Button variant="secondary" size="sm" onClick={() => setAllocating(row)}>
                      Assign
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>

          <ListPagination
            page={page}
            pageCount={ledger.data?.pageCount ?? 1}
            total={ledger.data?.total ?? 0}
            noun="payment"
            onPageChange={setPage}
          />
        </CardBody>
      </Card>

      <AllocatePaymentDialog payment={allocating} onClose={() => setAllocating(null)} />
    </div>
  )
}
