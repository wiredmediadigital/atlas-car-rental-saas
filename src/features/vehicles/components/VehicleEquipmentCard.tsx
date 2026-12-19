import { Card, CardBody, CardHeader } from '@/components/ui'

import { recordedEquipmentByGroup } from '../equipment'

export interface VehicleEquipmentCardProps {
  /** Straight off the fleet row. Null and an empty array read the same. */
  equipment: readonly string[] | null | undefined
}

/**
 * What is fitted to this vehicle.
 *
 * ONLY WHAT IS RECORDED IS SHOWN. There is no row of seventeen features with
 * crosses against the fourteen a car has not got, and that is a deliberate
 * refusal rather than a shortcut. An unticked box in the staff form means
 * "nobody ticked it", which covers both "this car has not got it" and "nobody
 * has been round the car yet" — and the column cannot tell those apart (see
 * the comment on `vehicles.vehicle_equipment`). Printing a cross would turn an
 * absence of information into a claim, and the person reading it would be at a
 * counter telling a customer the car has no reversing camera.
 *
 * So: present features, grouped, with their glyph and their name. Empty groups
 * are dropped entirely rather than rendered as a heading over nothing, which
 * is what keeps a car with one feature recorded to one line rather than three
 * headings' worth of whitespace.
 *
 * NO PRICES. Equipment is bolted to the car and travels with it; nothing here
 * is for sale, nothing here reaches an invoice, and the chargeable things an
 * agency hands over at the counter — a satnav, a child seat — are optional
 * products with their own module. Built-in navigation appearing here is the
 * fitted screen, not the rented box.
 */
export function VehicleEquipmentCard({ equipment }: VehicleEquipmentCardProps) {
  const groups = recordedEquipmentByGroup(equipment)

  return (
    <Card>
      <CardHeader
        title="Equipment & features"
        description="What is fitted to this vehicle, as recorded."
      />

      <CardBody>
        {groups.length === 0 ? (
          /*
           * "No equipment recorded", never "this vehicle has no equipment".
           * One is a statement about the record and is true; the other is a
           * statement about the car and nobody has checked it.
           */
          <p className="text-ink-subtle text-[0.8125rem] leading-5">
            No equipment recorded. Add what this vehicle has from Edit.
          </p>
        ) : (
          <div className="space-y-3.5">
            {groups.map((group) => (
              <section key={group.key} className="min-w-0">
                <p className="eyebrow mb-1.5">{group.title}</p>
                <ul className="flex flex-wrap gap-1.5">
                  {group.features.map((feature) => (
                    <li
                      key={feature.value}
                      className="border-line bg-surface-muted flex min-w-0 items-center gap-1.5 rounded-md border px-2 py-1"
                    >
                      <feature.icon
                        className="text-ink-subtle size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="text-ink text-[0.75rem] leading-4 break-words">
                        {feature.label}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  )
}
