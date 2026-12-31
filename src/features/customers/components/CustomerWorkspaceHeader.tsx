import { Building2, PencilLine, UserRound } from 'lucide-react'

import { Badge, Button } from '@/components/ui'
import type { ComplianceOptions } from '@/lib/compliance/expiry'
import { formatDate } from '@/lib/datetime/format'
import type { CustomerDirectoryEntry } from '@/types/database'

import { ArchivedBadge, DriverLicenceBadge, RentalEligibilityBadge } from './CustomerBadges'

export interface CustomerWorkspaceHeaderProps {
  customer: CustomerDirectoryEntry
  compliance: ComplianceOptions
  locale: string
  /** What the customer is doing right now, in a few words. Null when idle. */
  currentActivity?: string | null
  canEdit: boolean
  onEdit: () => void
  /** Context-appropriate primary actions, decided by the page. */
  actions?: React.ReactNode
  /** Secondary actions, already wrapped in their own menu by the page. */
  overflow?: React.ReactNode
}

/**
 * The customer header that stays put while the tabs change. RD-1, section 5.1.
 *
 * TWO THINGS ARE DELIBERATELY SEPARATE HERE, and the directive is explicit
 * about it: the DRIVING QUALIFICATION -- whether this person holds a licence
 * that is valid -- and the RENTAL ELIGIBILITY -- whether this agency is
 * willing to hire to them. A customer can hold a perfect licence and be
 * barred, or be in good standing with an expired one. Collapsing the two into
 * one "status" would destroy information the desk needs, so they are two
 * badges with two sources and they are never merged.
 *
 * NO NEW CUSTOMER NUMBER. The record carries no reference column at all, so
 * none is shown. Minting one so the header looked complete would create a
 * second way to refer to a person, which the agency would then have to
 * reconcile with the one it already uses.
 */
export function CustomerWorkspaceHeader({
  customer,
  compliance,
  locale,
  currentActivity = null,
  canEdit,
  onEdit,
  actions,
  overflow,
}: CustomerWorkspaceHeaderProps) {
  const isCompany = customer.customer_type === 'company'
  const Icon = isCompany ? Building2 : UserRound
  const isArchived = customer.archived_at !== null

  const name = customer.display_name
  const contact = [customer.phone, customer.email].filter(Boolean) as string[]

  return (
    <header className="border-line flex flex-wrap items-start gap-4 border-b pb-4">
      <span
        className="bg-surface-sunken text-ink-subtle grid size-11 shrink-0 place-items-center rounded-full"
        aria-hidden="true"
      >
        <Icon className="size-5" />
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-ink truncate text-[1.25rem] font-semibold">{name}</h1>
          {isArchived ? <ArchivedBadge /> : null}
          {isCompany ? <Badge tone="neutral">Company</Badge> : null}
        </div>

        {/*
          Primary contact, on one line, because a desk reaching for a phone
          number should not have to open a tab to find it.
        */}
        {contact.length > 0 ? (
          <p className="text-ink-muted mt-0.5 truncate text-[0.8125rem]">{contact.join(' · ')}</p>
        ) : (
          <p className="text-ink-subtle mt-0.5 text-[0.8125rem]">No contact details recorded</p>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {/* The qualification. About the licence. */}
          <DriverLicenceBadge customer={customer} compliance={compliance} />
          {/*
            The eligibility. About this agency's decision. Never merged with
            the licence.

            `showWhenClear` because section 5.1 asks for the eligibility to be
            IN the header, not only when it is bad news. Hidden while clear,
            the header would show one badge for a customer in good standing
            and two for a barred one, and a reader could not tell "allowed to
            rent" from "nobody has looked".
          */}
          <RentalEligibilityBadge state={customer.eligibility_state ?? 'can_rent'} showWhenClear />

          {/*
            NO CUSTOMER REFERENCE IS SHOWN, because customers do not have one.
            Section 5.1 asks for it "if one already exists" and forbids
            introducing a numbering system for presentation; the directory row
            carries no such column, so there is nothing honest to print here.
            A generated one would become a second way to refer to a person
            that the agency would then have to reconcile with the one it
            already uses. Rentals have references; people do not.
          */}

          <span className="text-ink-subtle text-[0.75rem]">
            Customer since{' '}
            {formatDate(new Date(customer.created_at), {
              locale,
              timeZone: compliance.timeZone,
            })}
          </span>

          {currentActivity ? (
            <span className="text-ink-muted text-[0.75rem] font-medium">{currentActivity}</span>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {actions}
        {canEdit ? (
          <Button variant="secondary" size="sm" leadingIcon={<PencilLine />} onClick={onEdit}>
            Edit customer
          </Button>
        ) : null}
        {overflow}
      </div>
    </header>
  )
}
