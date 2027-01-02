import { CalendarClock } from 'lucide-react'
import { Link } from 'react-router-dom'

import { rentalDetailPath } from '@/app/routes/paths'
import { CardBody, CardHeader, EmptyState } from '@/components/ui'
import { useTeamMembers } from '@/features/team/queries'
import type { ComplianceOptions } from '@/lib/compliance/expiry'
import { formatDate } from '@/lib/datetime/format'
import type { CustomerDirectoryEntry } from '@/types/database'

import {
  useCustomerActiveRentalReturnedAt,
  useCustomerLastReturnedAt,
  useCustomerRentalSummary,
} from '../queries'
import { CustomerEligibilityHistory } from './CustomerEligibilityHistory'

export interface CustomerActivityPanelProps {
  customer: CustomerDirectoryEntry
  compliance: ComplianceOptions
  locale: string
  timeZone: string
  role: 'owner' | 'admin' | 'manager' | 'staff' | null
}

/**
 * Rental history and money, read from the contracts that exist.
 *
 * Nothing here is invented: a customer with no rentals gets an empty state
 * rather than a row of zeroes dressed up as history. References are shown as
 * text rather than links because the Rentals module has no detail route yet, and
 * a link to a page that does not exist is worse than no link.
 */
export function CustomerActivityPanel({
  customer,
  compliance,
  locale,
  timeZone,
  role,
}: CustomerActivityPanelProps) {
  /*
   * RD-1, section 5.7. The eligibility history belongs HERE, not beside the
   * current status on Overview: a reader opening Activity is asking what has
   * happened to this customer, and the answer was on another tab.
   *
   * MANAGEMENT ONLY, AND THE SERVER DECIDES. The RLS policy on
   * customer_eligibility_events is app.has_min_role(organization_id,
   * 'manager'), so staff get no rows whatever this component does. The
   * history is not even requested for a role that may not read it.
   */
  const isManager = role === 'owner' || role === 'admin' || role === 'manager'
  const teamQuery = useTeamMembers(isManager)
  const actorNames = new Map(
    (teamQuery.data ?? []).map((member) => [member.user_id, member.display_name]),
  )
  /*
   * The cancelled count is already computed by customer_rental_summary and was
   * never rendered anywhere, so a cancelled reservation left no trace on the
   * account at all.
   *
   * RD-UAT-001, owner UAT 2027-01-01. THIS FIGURE COUNTS CONTRACTS, NOT ROWS.
   * It read `customer.rental_count`, which is `count(*)` over every rental
   * including drafts, under the label "Rentals" -- so a customer with six
   * contracts and one quotation was reported here as seven while the Overview
   * tab of the same customer said six and named the draft separately. The
   * count now comes from `contract_count`, which is the same population the
   * Overview counts, and the quotations are named rather than absorbed.
   *
   * It is read, never derived. The summary is an uncapped server-side count;
   * counting the rows the Rentals tab loaded would have silently capped the
   * figure at the twenty-five most recent contracts.
   */
  const rentalSummary = useCustomerRentalSummary(customer.customer_id).data
  const lastReturnedAt = useCustomerLastReturnedAt(customer.customer_id)
  const activeReturnedAt = useCustomerActiveRentalReturnedAt(customer.customer_id)
  // Only claim the customer is renting while a vehicle is genuinely out.
  const vehicleStillOut = Boolean(customer.active_rental_reference) && !activeReturnedAt.data
  const cancelledCount = Number(rentalSummary?.cancelled_count ?? 0)
  const draftCount = Number(rentalSummary?.draft_count ?? 0)
  const contractCount = rentalSummary ? Number(rentalSummary.contract_count) : null

  // Drafts are rentals, so a customer whose only row is a quotation still has
  // an Activity tab -- it reports nought contracts and one quotation, which is
  // the truth about them.
  const hasHistory = customer.rental_count > 0

  const contractNote = [
    draftCount > 0
      ? `${draftCount} draft quotation${draftCount === 1 ? '' : 's'}, not counted`
      : null,
    cancelledCount > 0 ? `${cancelledCount} cancelled` : null,
  ]
    .filter((part): part is string => part !== null)
    .join(' · ')

  return (
    <>
      <CardHeader
        title="Activity"
        description="Where this customer stands, and the decisions this agency has recorded about them."
      />

      <CardBody className="p-0">
        {!hasHistory ? (
          <EmptyState
            size="sm"
            icon={CalendarClock}
            title="No rentals yet"
            description="Contracts involving this customer will appear here once the first one is created."
          />
        ) : (
          <>
            <dl className="divide-line grid grid-cols-2 divide-x divide-y">
              <Figure
                label="Contracts"
                value={contractCount === null ? '—' : String(contractCount)}
                note={contractNote === '' ? undefined : contractNote}
              />
              <Figure
                label="First rental"
                value={
                  customer.first_rental_at
                    ? formatDate(new Date(customer.first_rental_at), {
                        locale,
                        timeZone: compliance.timeZone,
                      })
                    : '—'
                }
              />
              <Figure
                label="Last returned"
                value={
                  lastReturnedAt.data
                    ? formatDate(new Date(lastReturnedAt.data), {
                        locale,
                        timeZone: compliance.timeZone,
                      })
                    : lastReturnedAt.isError
                      ? 'Could not load'
                      : lastReturnedAt.isPending
                        ? 'Loading…'
                        : 'Not recorded'
                }
              />
              <Figure
                label="Currently"
                value={
                  vehicleStillOut
                    ? 'Renting'
                    : customer.active_rental_reference
                      ? 'Completion pending'
                      : customer.upcoming_rental_reference
                        ? 'Booked'
                        : 'Idle'
                }
              />
            </dl>

            {customer.active_rental_reference || customer.upcoming_rental_reference ? (
              <div className="border-line space-y-2 border-t px-5 py-4">
                {customer.active_rental_reference && customer.active_rental_ends_at ? (
                  <p className="text-[0.8125rem]">
                    <span className="text-ink-subtle">Out on </span>
                    {customer.active_rental_id ? (
                      <Link
                        to={rentalDetailPath(customer.active_rental_id)}
                        className="identifier hover:underline"
                      >
                        {customer.active_rental_reference}
                      </Link>
                    ) : (
                      <span className="identifier">{customer.active_rental_reference}</span>
                    )}
                    <span className="text-ink-muted">
                      {' '}
                      {vehicleStillOut ? (
                        <>
                          · due back{' '}
                          {formatDate(new Date(customer.active_rental_ends_at), {
                            locale,
                            timeZone: compliance.timeZone,
                          })}
                        </>
                      ) : (
                        <>· returned, completion pending</>
                      )}
                    </span>
                  </p>
                ) : null}

                {customer.upcoming_rental_reference && customer.upcoming_rental_starts_at ? (
                  <p className="text-[0.8125rem]">
                    <span className="text-ink-subtle">Next booking </span>
                    {customer.upcoming_rental_id ? (
                      <Link
                        to={rentalDetailPath(customer.upcoming_rental_id)}
                        className="identifier hover:underline"
                      >
                        {customer.upcoming_rental_reference}
                      </Link>
                    ) : (
                      <span className="identifier">{customer.upcoming_rental_reference}</span>
                    )}
                    <span className="text-ink-muted">
                      {' '}
                      · from{' '}
                      {formatDate(new Date(customer.upcoming_rental_starts_at), {
                        locale,
                        timeZone: compliance.timeZone,
                      })}
                    </span>
                  </p>
                ) : null}
              </div>
            ) : null}
          </>
        )}

        {/*
          Append-only, and it says so. There is no edit and no delete here
          because there is none in the schema either: `authenticated` holds
          SELECT on customer_eligibility_events and nothing else, so an
          UPDATE or a DELETE is refused by privilege before RLS is even
          consulted. A correction is a further decision.

          Nothing is invented. A customer with no recorded decisions gets the
          component's own empty state, never a manufactured "customer
          created" event.
        */}
        <div className="border-line border-t px-5 py-4">
          {isManager ? (
            <CustomerEligibilityHistory
              customerId={customer.customer_id}
              canViewHistory={isManager}
              canViewConfidential={isManager}
              actorNames={actorNames}
              locale={locale}
              timeZone={timeZone}
            />
          ) : (
            <p className="text-ink-subtle text-[0.75rem]">
              Eligibility decisions and the reasoning behind them are kept for management. The
              current status is on the Overview tab.
            </p>
          )}
        </div>
      </CardBody>
    </>
  )
}

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="px-5 py-3">
      <dt className="eyebrow">{label}</dt>
      <dd data-numeric="" className="text-ink mt-1 text-[0.8125rem] font-medium">
        {value}
        {note ? <span className="text-ink-subtle block font-normal">{note}</span> : null}
      </dd>
    </div>
  )
}
