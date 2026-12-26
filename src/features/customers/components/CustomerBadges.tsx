import { Badge, type BadgeTone } from '@/components/ui'
import { cn } from '@/lib/utils/cn'
import {
  COMPLIANCE_LABELS,
  type ComplianceOptions,
  type ComplianceState,
  evaluateCompliance,
} from '@/lib/compliance/expiry'
import type { CustomerDirectoryEntry, CustomerEligibilityState } from '@/types/database'

import { DRIVER_ELIGIBILITY_LABELS, type DriverEligibility, driverEligibility } from '../identity'

/**
 * Status presentation for customers.
 *
 * Expiry states come from the shared compliance rule that Vehicles uses, so a
 * licence "expiring soon" here means exactly what an insurance certificate
 * "expiring soon" means there — same window, same agency time zone, one
 * implementation.
 */

const ELIGIBILITY_TONE: Record<DriverEligibility, BadgeTone> = {
  eligible: 'positive',
  expired: 'critical',
  'no-licence': 'neutral',
  'expiry-unknown': 'caution',
}

export function resolveDriverEligibility(
  customer: Pick<CustomerDirectoryEntry, 'has_driver_license' | 'driver_license_expires_on'>,
  compliance: ComplianceOptions,
): { eligibility: DriverEligibility; expiry: ComplianceState } {
  const expiry = evaluateCompliance(customer.driver_license_expires_on, compliance).state

  return {
    eligibility: driverEligibility(
      {
        hasLicence: customer.has_driver_license,
        expiresOn: customer.driver_license_expires_on,
      },
      expiry,
    ),
    expiry,
  }
}

export function DriverLicenceBadge({
  customer,
  compliance,
  className,
}: {
  customer: Pick<CustomerDirectoryEntry, 'has_driver_license' | 'driver_license_expires_on'>
  compliance: ComplianceOptions
  className?: string
}) {
  const { eligibility, expiry } = resolveDriverEligibility(customer, compliance)

  // A licence that is valid but close to expiry is worth flagging before the
  // customer arrives to collect a car, not after.
  if (eligibility === 'eligible' && expiry === 'due-soon') {
    return (
      <Badge tone="caution" className={className}>
        Licence expiring soon
      </Badge>
    )
  }

  return (
    <Badge tone={ELIGIBILITY_TONE[eligibility]} className={className}>
      {DRIVER_ELIGIBILITY_LABELS[eligibility]}
    </Badge>
  )
}

const COMPLIANCE_TONE: Record<ComplianceState, BadgeTone> = {
  valid: 'positive',
  'due-soon': 'caution',
  expired: 'critical',
  unrecorded: 'neutral',
}

export function DocumentStateBadge({
  state,
  label,
  className,
}: {
  state: ComplianceState
  label?: string
  className?: string
}) {
  return (
    <Badge tone={COMPLIANCE_TONE[state]} className={className}>
      {label ?? COMPLIANCE_LABELS[state]}
    </Badge>
  )
}

export function ArchivedBadge({ className }: { className?: string }) {
  return (
    <Badge tone="neutral" className={className}>
      Archived
    </Badge>
  )
}

const RENTAL_ELIGIBILITY_TONE: Record<CustomerEligibilityState, BadgeTone> = {
  can_rent: 'positive',
  flagged: 'caution',
  restricted: 'critical',
  do_not_rent: 'critical',
}

export const RENTAL_ELIGIBILITY_LABELS: Record<CustomerEligibilityState, string> = {
  can_rent: 'Can rent',
  flagged: 'Flagged',
  restricted: 'Restricted',
  do_not_rent: 'Do not rent',
}

/**
 * Whether this customer may enter a NEW rental commitment.
 *
 * `showWhenClear` is false by default, and that default belongs to a list: a
 * column of "Can rent" badges beside every ordinary customer is noise, and the
 * badge earns its place by being the exception. On a profile the opposite is
 * true -- the absence of a badge is not an answer, and W2-F08 is about the
 * profile answering both questions rather than one.
 */
export function RentalEligibilityBadge({
  state,
  className,
  showWhenClear = false,
}: {
  state: CustomerEligibilityState | undefined
  className?: string
  showWhenClear?: boolean
}) {
  if (!state) return null
  if (state === 'can_rent' && !showWhenClear) return null
  return (
    <Badge tone={RENTAL_ELIGIBILITY_TONE[state]} className={className}>
      {RENTAL_ELIGIBILITY_LABELS[state]}
    </Badge>
  )
}

/**
 * The two questions a desk asks about a person, side by side and labelled.
 *
 * W2-F08. They are genuinely different questions with genuinely different
 * answers: a customer can hold a valid licence and still be prohibited from
 * taking a new booking, and the profile used to show only the licence. Putting
 * the rental answer somewhere further down the page made the licence badge read
 * as the whole status, which is how a Do-not-rent customer gets to the counter.
 *
 * It adds no state, persists nothing and decides nothing. Both values are read
 * from fields the profile already had, and the authoritative refusal stays with
 * `app.guard_customer_eligibility_rental_commitment`. The management reasoning
 * behind an eligibility decision is not here and is not fetched: that lives on
 * `customer_eligibility_events`, manager-only at the database, and is shown by
 * the eligibility panel further down for the roles that may read it.
 */
export function CustomerStatusSummary({
  customer,
  compliance,
  eligibilityState,
  className,
}: {
  customer: Pick<CustomerDirectoryEntry, 'has_driver_license' | 'driver_license_expires_on'>
  compliance: ComplianceOptions
  eligibilityState: CustomerEligibilityState | undefined
  className?: string
}) {
  return (
    <div className={cn('flex flex-wrap items-start gap-x-6 gap-y-2', className)}>
      <div className="space-y-1">
        <p className="eyebrow">Driving qualification</p>
        <DriverLicenceBadge customer={customer} compliance={compliance} />
      </div>
      <div className="space-y-1">
        <p className="eyebrow">Rental eligibility</p>
        <RentalEligibilityBadge state={eligibilityState ?? 'can_rent'} showWhenClear />
      </div>
    </div>
  )
}
