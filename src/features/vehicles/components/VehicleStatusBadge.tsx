import { Badge, type BadgeTone } from '@/components/ui'
import type { ComplianceState } from '@/lib/compliance/expiry'
import { COMPLIANCE_LABELS } from '@/lib/compliance/expiry'
import type { VehicleStatus } from '@/types/database'

/**
 * The single definition of how a vehicle state looks.
 *
 * Every list row, detail header and dashboard tile reads from here, so a car
 * that is "In maintenance" is the same colour and the same word everywhere.
 */
const VEHICLE_STATUS: Record<VehicleStatus, { label: string; tone: BadgeTone; hint: string }> = {
  available: {
    label: 'Available',
    tone: 'positive',
    hint: 'On the lot and ready to hire out.',
  },
  rented: {
    label: 'Rented',
    tone: 'info',
    hint: 'Currently out with a customer.',
  },
  reserved: {
    label: 'Reserved',
    tone: 'caution',
    hint: 'Committed to a booking that has started.',
  },
  maintenance: {
    label: 'In maintenance',
    tone: 'critical',
    hint: 'Being serviced or repaired; not bookable.',
  },
  unavailable: {
    label: 'Off the road',
    tone: 'neutral',
    hint: 'Withdrawn from service; not bookable.',
  },
}

/**
 * The car is back, but the rental it was out on has not been closed.
 *
 * UAT. A vehicle that had been handed back still read "Rented. Currently out
 * with a customer", which was not true of the car and contradicted the rental
 * beside it, whose own badge has said "Returned" since W2-F09.
 *
 * It is NOT a sixth status and it changes no availability rule: the rental
 * still holds the vehicle until it is completed, `effective_status` is still
 * `rented` and `is_available_now` is still false. The only thing corrected is
 * what the screen says is happening, which is the thing that was wrong.
 */
const RETURNED = {
  label: 'Returned',
  tone: 'info',
  hint: 'Back on the lot. The rental is open until it is completed.',
} as const

function presentation(status: VehicleStatus, returnedAt?: string | null) {
  if (status === 'rented' && returnedAt) return RETURNED
  return VEHICLE_STATUS[status]
}

export function vehicleStatusLabel(status: VehicleStatus, returnedAt?: string | null): string {
  return presentation(status, returnedAt).label
}

export function vehicleStatusHint(status: VehicleStatus, returnedAt?: string | null): string {
  return presentation(status, returnedAt).hint
}

export function VehicleStatusBadge({
  status,
  returnedAt,
  className,
}: {
  status: VehicleStatus
  /** When the vehicle's open rental recorded its return, if it has. */
  returnedAt?: string | null
  className?: string
}) {
  const { label, tone } = presentation(status, returnedAt)
  return (
    <Badge tone={tone} withDot className={className}>
      {label}
    </Badge>
  )
}

const COMPLIANCE_TONE: Record<ComplianceState, BadgeTone> = {
  valid: 'positive',
  'due-soon': 'caution',
  expired: 'critical',
  unrecorded: 'neutral',
}

export function complianceTone(state: ComplianceState): BadgeTone {
  return COMPLIANCE_TONE[state]
}

export function ComplianceBadge({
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
