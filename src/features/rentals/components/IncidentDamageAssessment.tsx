import { Card, CardBody, CardHeader, Spinner } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'

import { useDamageAssessments } from '../queries'

import { DamageAssessmentRow } from './DamageAssessments'

/**
 * The damage assessment for one incident, shown on the incident.
 *
 * RC-UAT-002. THE SAME RECORD, through the relationship it already has.
 * There is no second assessment table, no incident-scoped copy and no second
 * read model: this calls `rental_damage_assessment_list` for the rental the
 * incident belongs to and shows the row for this incident. One authoritative
 * source, rendered by the same component the rental uses.
 *
 * It is deliberately NOT part of "What this has cost". An assessment is what
 * the damage was judged to be worth; an expense is money the agency actually
 * spent. Recording an assessment spends nothing, and merging the two would
 * make a $350 assessment look like a $350 cost the agency had incurred.
 */
export interface IncidentDamageAssessmentProps {
  readonly incidentId: string
  /** Null where the incident is not attached to a rental; nothing is shown. */
  readonly rentalId: string | null
  readonly locale: string
  readonly timeZone: string
}

export function IncidentDamageAssessment({
  incidentId,
  rentalId,
  locale,
  timeZone,
}: IncidentDamageAssessmentProps) {
  const query = useDamageAssessments(rentalId ?? undefined)

  // An incident with no rental can carry no assessment: the assessment
  // function refuses an incident that does not belong to the rental it is
  // assessed against. Nothing to show, and nothing to explain.
  if (rentalId === null) return null

  const assessment = (query.data ?? []).find((row) => row.incident_id === incidentId)

  // Nothing assessed. Silent rather than empty here, because an incident
  // page is not the place that has to prove an assessment is absent — the
  // rental's Damage assessments section says so explicitly.
  if (!query.isPending && !assessment) return null

  return (
    <Card>
      <CardHeader
        title="Damage assessment"
        description="What this damage was assessed at, and what the customer was liable for. Separate from what the incident has actually cost the agency."
      />
      <CardBody>
        {query.isPending || !assessment ? (
          <p className="text-ink-muted inline-flex items-center gap-2 text-[0.8125rem]">
            <Spinner />
            Looking for an assessment…
          </p>
        ) : (
          <ul>
            <DamageAssessmentRow
              assessment={assessment}
              money={(minor) => formatMoney(minor, assessment.currency, { locale })}
              locale={locale}
              timeZone={timeZone}
              // The reference is the page the reader is already on.
              showIncident={false}
            />
          </ul>
        )}
      </CardBody>
    </Card>
  )
}
