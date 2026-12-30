import { Link } from 'react-router-dom'

import { incidentDetailPath } from '@/app/routes/paths'
import { Badge, Card, CardBody, CardHeader, Spinner, type BadgeTone } from '@/components/ui'
import { formatDateTime } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'
import type { RentalDamageAssessmentSummary } from '@/types/database'

import {
  damageAssessmentOutcome,
  damageAssessmentOutcomeLabel,
  damageAssessmentOutcomeTag,
  damageChargeStatusLabel,
  damageProtectionLabel,
  type DamageAssessmentOutcome,
} from '../damage-assessment'

/**
 * Damage assessments on a rental, as a record in their own right.
 *
 * RC-UAT-001. THIS SECTION IS THE CORRECTION. The assessment was recorded
 * correctly by the database and read correctly by `fetchDamageAssessments`;
 * nothing called that function, and no screen had anywhere to put an
 * assessment that raised no charge. An assessment covered in full by
 * protection appears in no charge review — there is nothing to decide — so
 * without this section a $350 assessment against an agreed zero excess was
 * invisible everywhere in the application.
 *
 * DELIBERATELY SEPARATE FROM CUSTOMER CHARGES, and placed away from them. An
 * assessment is what the agency found; a charge is what the customer owes,
 * and the two are not the same event. Nothing here is a financial line, no
 * zero-value row is invented to give an assessment something to sit in, and
 * no figure on this card moves any money.
 */
function outcomeTone(outcome: DamageAssessmentOutcome): BadgeTone {
  switch (outcome) {
    case 'covered_in_full':
    case 'no_charge':
      return 'positive'
    case 'capped_at_excess':
      return 'caution'
    case 'charged_in_full':
      return 'critical'
  }
}

export interface DamageAssessmentsProps {
  readonly assessments: readonly RentalDamageAssessmentSummary[]
  readonly isLoading: boolean
  readonly currency: string
  readonly locale: string
  readonly timeZone: string
  /**
   * Shown when there are none. The rental says so plainly rather than hiding
   * the section: "no assessments" and "assessments you cannot see" look
   * identical when the card is absent, which is the whole defect.
   */
  readonly emptyMessage?: string
}

export function DamageAssessments({
  assessments,
  isLoading,
  currency,
  locale,
  timeZone,
  emptyMessage = 'No damage has been assessed on this rental.',
}: DamageAssessmentsProps) {
  const money = (minor: number) => formatMoney(minor, currency, { locale })

  return (
    <Card id="damage-assessments">
      <CardHeader
        title="Damage assessments"
        description="What was assessed, and what the customer was liable for after the agreed protection. An assessment is a record of what was found; it is not itself a charge."
      />
      <CardBody>
        {isLoading ? (
          <p className="text-ink-muted inline-flex items-center gap-2 text-[0.8125rem]">
            <Spinner />
            Looking for assessments…
          </p>
        ) : assessments.length === 0 ? (
          <p className="text-ink-muted text-[0.8125rem]">{emptyMessage}</p>
        ) : (
          <ul className="divide-line divide-y">
            {assessments.map((assessment) => (
              <DamageAssessmentRow
                key={assessment.id}
                assessment={assessment}
                money={money}
                locale={locale}
                timeZone={timeZone}
              />
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  )
}

/**
 * One assessment, on the rental or on an incident page.
 *
 * Exported because the incident detail shows THE SAME ASSESSMENT through its
 * existing relationship rather than a second record of its own: one row, one
 * renderer, one authoritative source.
 */
export function DamageAssessmentRow({
  assessment,
  money,
  locale,
  timeZone,
  showIncident = true,
}: {
  readonly assessment: RentalDamageAssessmentSummary
  readonly money: (minor: number) => string
  readonly locale: string
  readonly timeZone: string
  readonly showIncident?: boolean
}) {
  const outcome = damageAssessmentOutcome(assessment)

  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          {showIncident ? (
            <p className="text-ink text-[0.9375rem] font-medium">
              <Link
                to={incidentDetailPath(assessment.incident_id)}
                className="underline underline-offset-2"
              >
                {assessment.incident_reference}
              </Link>
              <span className="text-ink-muted font-normal">
                {' — '}
                {assessment.incident_description}
              </span>
            </p>
          ) : null}
          <p className="text-ink-muted mt-0.5 text-[0.8125rem]">
            Assessed {formatDateTime(new Date(assessment.assessed_at), { locale, timeZone })}
            {assessment.assessed_by_name === null ? '' : ` by ${assessment.assessed_by_name}`}
          </p>
        </div>
        <Badge tone={outcomeTone(outcome)}>{damageAssessmentOutcomeTag(outcome)}</Badge>
      </div>

      <dl className="mt-3 grid gap-x-6 gap-y-2 text-[0.8125rem] sm:grid-cols-3">
        <div>
          <dt className="text-ink-muted">Assessed damage</dt>
          <dd className="text-ink font-medium tabular-nums">
            {money(assessment.assessed_amount_minor)}
          </dd>
        </div>
        <div>
          <dt className="text-ink-muted">Applicable excess</dt>
          <dd className="text-ink font-medium tabular-nums">
            {assessment.excess_minor === null ? 'None recorded' : money(assessment.excess_minor)}
          </dd>
        </div>
        <div>
          <dt className="text-ink-muted">Customer liability</dt>
          <dd className="text-ink font-medium tabular-nums">
            {money(assessment.customer_liable_minor)}
          </dd>
        </div>
      </dl>

      <p className="text-ink mt-3 text-[0.8125rem] font-medium">
        {damageAssessmentOutcomeLabel(outcome)}
      </p>
      <p className="text-ink-muted mt-1 text-[0.8125rem]">
        {damageProtectionLabel(assessment.protection_decision, assessment.excess_minor, money)}{' '}
        {damageChargeStatusLabel(assessment.proposed_charge_status)}
      </p>

      <div className="bg-surface-inset mt-3 rounded-md px-3 py-2">
        <p className="text-ink-muted text-[0.75rem] font-medium tracking-wide uppercase">
          Assessment findings
        </p>
        <p className="text-ink mt-1 text-[0.8125rem] whitespace-pre-wrap">
          {assessment.assessment_notes}
        </p>
      </div>
    </li>
  )
}
