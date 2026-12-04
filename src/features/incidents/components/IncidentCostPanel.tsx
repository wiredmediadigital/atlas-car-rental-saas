import { Card, CardBody, Spinner } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'

import { useIncidentCost } from '../queries'

/**
 * What this incident has cost the agency.
 *
 * WHY THIS WAS NOT HERE BEFORE. `expenses` carried no `incident_id`, so the
 * only route from an incident to money was through a maintenance record. A
 * cost that never became maintenance work — an excess paid on a claim, a
 * fine, a third party settled with directly — could not be attributed to the
 * incident at all, and a figure that cannot be recorded is a figure the
 * agency cannot use when it decides whether its excess is set correctly.
 * That was MP-006, and it is closed.
 *
 * ONE ROW PER CURRENCY, because the database returns one row per currency.
 * An excess paid abroad and a third party settled at home are both costs of
 * the same accident, and their sum is not a number anybody can use — it would
 * need a rate, on a date, from a source this product does not have.
 */

export interface IncidentCostPanelProps {
  readonly incidentId: string
}

export function IncidentCostPanel({ incidentId }: IncidentCostPanelProps) {
  const cost = useIncidentCost(incidentId)
  const rows = cost.data ?? []

  return (
    <Card>
      <CardBody className="space-y-2">
        <h2 className="text-sm font-semibold">What this has cost</h2>

        {cost.isPending ? <Spinner label="Loading costs" /> : null}

        {!cost.isPending && rows.length === 0 ? (
          <p className="text-ink-subtle text-sm">
            Nothing has been attributed yet. A cost reaches an incident either by naming it directly
            or through maintenance work raised from it.
          </p>
        ) : null}

        {rows.map((row) => (
          <p key={row.currency} className="text-lg font-semibold">
            {formatMoney(row.amount_minor, row.currency)}
          </p>
        ))}

        {rows.length > 1 ? (
          <p className="text-ink-subtle text-sm">
            Shown separately by currency. Adding them would need an exchange rate this product does
            not hold.
          </p>
        ) : null}
      </CardBody>
    </Card>
  )
}
