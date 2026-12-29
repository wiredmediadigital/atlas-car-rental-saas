import { Badge, Card } from '@/components/ui'
import type { VehicleFleetEntry } from '@/types/database'

import { VehicleRestrictions } from './VehicleRestrictions'
import { VehicleStatusBadge, vehicleStatusHint } from './VehicleStatusBadge'
import { VehicleThumbnail } from './VehicleThumbnail'

export interface VehicleIdentityCardProps {
  vehicle: VehicleFleetEntry
  /** The primary photograph, when one has been uploaded and signed. */
  imageUrl: string | undefined
  isArchived: boolean
  canManageRestrictions: boolean
  locale: string
  timeZone: string
}

/**
 * Who this vehicle is and what state it is in, in one strip.
 *
 * The photograph used to be a 4:3 panel a quarter of the page wide, which on a
 * fleet where most vehicles have no photograph yet meant a large empty box
 * above every fact worth reading. It is a thumbnail here — big enough to
 * recognise a car from, small enough that its absence costs nothing.
 *
 * The identity facts (registration, year, colour) sit beside it rather than in
 * the page title, so the title stays the make and model and the facts can wrap
 * without pushing the actions around. State is a badge AND a sentence: an
 * amber dot on its own tells somebody who cannot see colour nothing at all.
 *
 * Custody — who has the car and when it is due back — is deliberately NOT
 * repeated here. It is the fourth operational metric directly below, which is
 * part of the same header block, and saying it twice in fifty pixels is how a
 * header starts growing again.
 */
export function VehicleIdentityCard({
  vehicle,
  imageUrl,
  isArchived,
  canManageRestrictions,
  locale,
  timeZone,
}: VehicleIdentityCardProps) {
  return (
    <Card>
      <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start">
        {/* One size at every width. The thumbnail grew to 144px on a desktop
            and took the card's minimum height up with it, for a photograph most
            fleets have not uploaded yet. 112px still recognises a car. */}
        <div className="border-line bg-surface-inset aspect-[4/3] w-28 shrink-0 overflow-hidden rounded-md border">
          <VehicleThumbnail url={imageUrl} make={vehicle.make} model={vehicle.model} size="lg" />
        </div>

        <div className="min-w-0 flex-1 space-y-2.5">
          {/* The identity facts and the state badges share one row instead of
              stacking into two. Both are short: stacked, they spent a line
              each and left the right-hand half of a wide card empty; on one
              row the line reaches the card's edge and the block loses a row of
              height. They still wrap apart on a phone, where there is no spare
              width to put them in. */}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="identifier text-ink break-all">{vehicle.registration_plate}</span>
              {vehicle.model_year !== null ? (
                <span data-numeric="" className="text-ink-muted text-[0.8125rem]">
                  {vehicle.model_year}
                </span>
              ) : null}
              {vehicle.color ? (
                <span className="text-ink-muted text-[0.8125rem]">{vehicle.color}</span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <VehicleStatusBadge
                status={vehicle.effective_status}
                returnedAt={vehicle.current_rental_returned_at}
              />
              {/* Said either way round. A missing "Bookable now" is an absence,
                  and an absence is not something a person reads. */}
              <Badge tone="neutral">
                {vehicle.is_available_now ? 'Bookable now' : 'Not bookable'}
              </Badge>
            </div>
          </div>

          <p className="text-ink-muted text-[0.8125rem] leading-5">
            {vehicleStatusHint(vehicle.effective_status, vehicle.current_rental_returned_at)}
          </p>

          {!isArchived ? (
            <VehicleRestrictions
              vehicleId={vehicle.vehicle_id}
              operationalStatus={vehicle.operational_status}
              offRoadReason={vehicle.off_road_reason ?? null}
              offRoadAt={vehicle.off_road_at ?? null}
              legacyMaintenanceRestriction={vehicle.legacy_maintenance_restriction ?? false}
              maintenanceId={vehicle.maintenance_id ?? null}
              maintenanceReference={vehicle.maintenance_reference ?? null}
              canManage={canManageRestrictions}
              locale={locale}
              timeZone={timeZone}
            />
          ) : null}
        </div>
      </div>
    </Card>
  )
}
