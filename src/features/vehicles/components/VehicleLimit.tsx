import { paths } from '@/app/routes/paths'
import { Alert, ButtonLink } from '@/components/ui'
import { SUPPORT_EMAIL } from '@/features/help/constants'
import { usePermission } from '@/features/workspace/workspace-context'

import { vehicleLimitCopy } from '../limit'
import { useVehicleLimit } from '../queries'

/**
 * "5 of 5 vehicle slots used", beside the Vehicles heading. Hidden while the
 * number is unknown and when there is no limit: a denominator that means
 * nothing is worse than none.
 *
 * RC-UAT-007 (P3). It read "29 of 50" and named neither number. BOTH WERE
 * VERIFIED BEFORE THE WORDING CHANGED, because a label that confidently
 * describes the wrong thing is worse than a bare pair of figures:
 * `public.vehicle_limit_status` returns `app.vehicle_count_of`, which counts
 * vehicles with `archived_at is null`, against `app.vehicle_limit_of`, which
 * is the plan's allowance or the agency's own override. So the numerator is
 * the fleet a plan is charged for and a RETIRED VEHICLE DOES NOT COUNT
 * AGAINST IT -- which is why the owner's 29 sits beside one retired vehicle
 * and not 30.
 *
 * Nothing about enforcement or counting is changed here. This is the sentence,
 * and only the sentence.
 */
export function VehicleLimitCounter() {
  const { data } = useVehicleLimit()
  if (!data || data.limit === null) return null

  return (
    <span
      className="bg-surface-inset text-ink-muted rounded-full px-2.5 py-0.5 text-[0.8125rem] font-medium tabular-nums"
      title="Vehicles in your fleet, out of what your plan covers. Retired vehicles do not count."
    >
      {data.count} of {data.limit} vehicle slots used
      <span className="sr-only">
        . Your plan covers {data.limit} vehicles; retired vehicles do not count towards it.
      </span>
    </span>
  )
}

/** The one message at the limit. Silent below it. */
export function VehicleLimitNotice() {
  const { data } = useVehicleLimit()
  const canManageBilling = usePermission('billing.manage')
  const copy = data ? vehicleLimitCopy(data, canManageBilling) : null
  if (!copy) return null

  return (
    <Alert
      tone="info"
      actions={
        copy.action === 'upgrade' ? (
          <ButtonLink to={paths.billing} size="sm" variant="primary">
            Upgrade
          </ButtonLink>
        ) : copy.action === 'contact' ? (
          <a
            href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Vehicle limit')}`}
            className="font-medium underline"
          >
            Email {SUPPORT_EMAIL}
          </a>
        ) : null
      }
    >
      {copy.sentence}
    </Alert>
  )
}
