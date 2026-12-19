import { Wrench } from 'lucide-react'
import { Link } from 'react-router-dom'

import { maintenanceDetailPath, paths } from '@/app/routes/paths'
import { ButtonLink, Card, CardBody, CardHeader, EmptyState } from '@/components/ui'
import { formatDate } from '@/lib/datetime/format'

export interface VehicleMaintenanceContextProps {
  vehicleId: string
  maintenanceId: string | null
  maintenanceReference: string | null
  maintenanceTitle: string | null
  maintenanceOverdue: boolean
  upcomingMaintenanceId: string | null
  upcomingMaintenanceReference: string | null
  upcomingMaintenanceStart: string | null
  canSchedule: boolean
  locale: string
  timeZone: string
}

/**
 * The maintenance records this vehicle is attached to right now.
 *
 * It reads the context the fleet view already carries — the open record and
 * the next scheduled one — and otherwise navigates. The maintenance module
 * owns the records, the history and the scheduling; a second copy of that
 * here is how two screens end up disagreeing about when a car is due back.
 *
 * The service plan itself (status, next date, next mileage, both recurrences)
 * is on the Service and maintenance card in Overview, which reads the
 * authoritative plan. It is not repeated here.
 *
 * Nothing on this card restricts a vehicle. Taking it off the road and
 * returning it to service are header actions, where they have always been.
 */
export function VehicleMaintenanceContext({
  vehicleId,
  maintenanceId,
  maintenanceReference,
  maintenanceTitle,
  maintenanceOverdue,
  upcomingMaintenanceId,
  upcomingMaintenanceReference,
  upcomingMaintenanceStart,
  canSchedule,
  locale,
  timeZone,
}: VehicleMaintenanceContextProps) {
  const hasCurrent = Boolean(maintenanceId && maintenanceReference)
  const hasUpcoming = Boolean(upcomingMaintenanceReference && upcomingMaintenanceStart)

  return (
    <Card>
      <CardHeader
        title="Maintenance records"
        description="Work recorded against this vehicle."
        actions={
          <ButtonLink
            size="sm"
            variant="secondary"
            leadingIcon={<Wrench />}
            to={`${paths.maintenance}?vehicle=${vehicleId}`}
          >
            Open maintenance history
          </ButtonLink>
        }
      />
      <CardBody className="space-y-3">
        {!hasCurrent && !hasUpcoming ? (
          <EmptyState
            size="sm"
            icon={Wrench}
            title="No open or scheduled work"
            description="Completed work stays in the maintenance history, which the button above opens."
            action={
              canSchedule ? (
                <ButtonLink
                  size="sm"
                  variant="secondary"
                  to={`${paths.maintenanceNew}?vehicle=${vehicleId}`}
                >
                  Schedule maintenance
                </ButtonLink>
              ) : undefined
            }
          />
        ) : null}

        {hasCurrent ? (
          <div className="border-line bg-surface-muted rounded-md border p-3 text-[0.8125rem]">
            <p className="font-medium">In maintenance · {maintenanceReference}</p>
            <p className="text-ink-muted mt-0.5 leading-5">
              {maintenanceTitle ?? 'Active maintenance'}
              {maintenanceOverdue ? ' · Overdue' : ''}
            </p>
            <Link
              className="text-brand-700 mt-1.5 inline-block hover:underline"
              to={maintenanceDetailPath(maintenanceId!)}
            >
              View maintenance details
            </Link>
          </div>
        ) : null}

        {hasUpcoming ? (
          <div className="border-line rounded-md border p-3 text-[0.8125rem]">
            <p className="font-medium">Upcoming · {upcomingMaintenanceReference}</p>
            <p className="text-ink-muted mt-0.5 leading-5">
              Starts{' '}
              {formatDate(new Date(upcomingMaintenanceStart!), {
                locale,
                timeZone,
              })}
            </p>
            {upcomingMaintenanceId ? (
              <Link
                className="text-brand-700 mt-1.5 inline-block hover:underline"
                to={maintenanceDetailPath(upcomingMaintenanceId)}
              >
                View scheduled maintenance
              </Link>
            ) : null}
          </div>
        ) : null}
      </CardBody>
    </Card>
  )
}
