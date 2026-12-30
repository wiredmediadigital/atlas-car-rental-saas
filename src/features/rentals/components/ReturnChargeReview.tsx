import { ChevronDown, ShieldAlert } from 'lucide-react'
import { useState } from 'react'

import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Dialog,
  DialogContent,
  Field,
  Input,
  Select,
  Spinner,
  Textarea,
  type BadgeTone,
} from '@/components/ui'
import type { RentalIncidentRow } from '@/features/incidents/api'
import { formatDateTime } from '@/lib/datetime/format'
import { formatMoney, parseMoneyToMinor } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'
import { cn } from '@/lib/utils/cn'
import type { RentalChargeReviewRow, RentalDamageAssessmentRow } from '@/types/database'

import {
  CHARGE_REVIEW_CATEGORY_LABELS,
  chargeReviewCategoryLabel,
  chargeReviewStatus,
  explainChargeReviewRow,
  summariseChargeReview,
  type ChargeReviewFact,
} from '../charge-review'

/**
 * What the desk decides when a vehicle comes back.
 *
 * THIS IS PART OF THE RETURN, NOT A FINANCE SCREEN. It sits on the rental the
 * desk already has open, below the lifecycle strip, between recording the
 * vehicle back and completing the hire. There is no separate workspace to
 * navigate to and no second copy of the contract: the hire, the extras and
 * every manual charge stay in Financials, and this shows only what the return
 * itself produced.
 *
 * FOUR KINDS OF ROW, AND THEY ARE NOT THE SAME THING.
 *
 *   * A proposal the policy calculated and nobody has decided. It is NOT
 *     money. It reaches no total and no invoice until somebody presses a
 *     button here.
 *   * A proposal confirmed, at the calculated amount or an adjusted one. It is
 *     on the contract, and the reason for any adjustment is on it too.
 *   * A proposal waived, with the reason and the person who waived it. Shown
 *     and not hidden: "we decided not to charge for this" is an answer the
 *     customer may ask about next week.
 *   * A charge already posted — the distance the engine priced at the return,
 *     and anything else charged since. No decision is offered on these,
 *     because deciding them again would be charging them twice.
 *
 * NOTHING HERE COLLECTS MONEY. Confirming posts a charge to the contract. It
 * does not take a card payment and does not touch the security deposit; both
 * remain their own deliberate actions in Money.
 */

const TONE: Record<string, BadgeTone> = {
  neutral: 'neutral',
  caution: 'caution',
  positive: 'positive',
  muted: 'neutral',
}

export interface ConfirmDecision {
  readonly proposalId: string
  readonly amountMinor: number | null
  readonly reason: string | null
}

export interface WaiveDecision {
  readonly proposalId: string
  readonly reason: string
}

export interface DamageAssessment {
  readonly incidentId: string
  readonly assessedAmountMinor: number
  readonly assessmentNotes: string
}

export interface ReturnChargeReviewProps {
  readonly rows: readonly RentalChargeReviewRow[]
  readonly isLoading: boolean
  readonly loadError: string | null
  readonly currency: string
  readonly locale: string
  readonly timeZone: string
  /** False on a completed or cancelled rental: the review becomes a record. */
  readonly canDecide: boolean
  /** Assessing damage is a manager's decision, not a desk one. */
  readonly canAssessDamage: boolean
  /** The rental was agreed under a structured damage policy. */
  readonly damagePolicyAgreed: boolean
  readonly incidents: readonly RentalIncidentRow[]
  readonly incidentsLoading: boolean
  /**
   * The rental's odometer readings and distance unit, for the excess distance
   * explanation. Measurements only — every money figure still comes from the
   * posted row.
   */
  readonly distance?: {
    readonly pickupOdometer: number | null
    readonly returnOdometer: number | null
    readonly unit: string
  }
  /** True while any decision is in flight. Every button waits for it. */
  readonly isDeciding: boolean
  readonly onConfirm: (decision: ConfirmDecision) => Promise<unknown>
  readonly onWaive: (decision: WaiveDecision) => Promise<unknown>
  /*
   * Resolves with the ASSESSMENT, which is what is always recorded. The
   * screen reads `customer_liable_minor` from it to say which of the two
   * successful outcomes happened, rather than guessing from the absence of a
   * new charge row — an absence that also means "nothing happened".
   */
  readonly onAssessDamage: (assessment: DamageAssessment) => Promise<RentalDamageAssessmentRow>
  /*
   * Incidents already assessed on this rental. RC-UAT-001's second face: a
   * zero-liability assessment raises no proposal, so `rows` never learns of
   * it and the incident stayed in the Assess list afterwards — inviting a
   * second attempt the database correctly refuses. The refusal is the
   * boundary; not offering the mistake is the courtesy.
   */
  readonly assessedIncidentIds: readonly string[]
}

function FactList({ title, facts }: { title: string; facts: readonly ChargeReviewFact[] }) {
  if (facts.length === 0) return null
  return (
    <div>
      <p className="text-ink-subtle text-[0.6875rem] font-medium tracking-wide uppercase">
        {title}
      </p>
      <dl className="mt-1 space-y-0.5">
        {facts.map((fact) => (
          <div key={fact.label} className="flex items-baseline justify-between gap-3">
            <dt className="text-ink-muted text-[0.75rem]">{fact.label}</dt>
            <dd className="text-ink text-right text-[0.75rem]">{fact.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export function ReturnChargeReview({
  rows,
  isLoading,
  loadError,
  currency,
  locale,
  timeZone,
  canDecide,
  canAssessDamage,
  damagePolicyAgreed,
  incidents,
  incidentsLoading,
  distance,
  isDeciding,
  onConfirm,
  onWaive,
  onAssessDamage,
  assessedIncidentIds,
}: ReturnChargeReviewProps) {
  const [expanded, setExpanded] = useState<string | null>(null)
  const [adjusting, setAdjusting] = useState<RentalChargeReviewRow | null>(null)
  const [waiving, setWaiving] = useState<RentalChargeReviewRow | null>(null)
  const [assessing, setAssessing] = useState(false)

  const [amountDraft, setAmountDraft] = useState('')
  const [reasonDraft, setReasonDraft] = useState('')
  const [incidentDraft, setIncidentDraft] = useState('')
  const [notesDraft, setNotesDraft] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  /*
   * RC-UAT-003. What actually happened, said out loud.
   *
   * The form closed on success and said nothing, so "recorded, covered in
   * full, no charge" and "nothing happened" looked identical — and with no
   * section reading assessments back, they stayed identical afterwards. The
   * two successful outcomes are now named, and so is the one that produces a
   * charge to confirm.
   */
  const [assessmentNotice, setAssessmentNotice] = useState<string | null>(null)

  const money = (minor: number) => formatMoney(minor, currency, { locale })
  const summary = summariseChargeReview(rows)

  const closeDialogs = () => {
    setAdjusting(null)
    setWaiving(null)
    setAssessing(false)
    setAmountDraft('')
    setReasonDraft('')
    setIncidentDraft('')
    setNotesDraft('')
    setFormError(null)
    setSubmitError(null)
  }

  const run = async (action: () => Promise<unknown>) => {
    setSubmitError(null)
    try {
      await action()
      closeDialogs()
    } catch (error) {
      setSubmitError(toErrorMessage(error))
    }
  }

  const confirmAsProposed = (row: RentalChargeReviewRow) =>
    run(() => onConfirm({ proposalId: row.proposal_id!, amountMinor: null, reason: null }))

  const submitAdjustment = async () => {
    if (!adjusting) return
    const minor = parseMoneyToMinor(amountDraft, currency)
    if (minor === null || minor <= 0) {
      setFormError(
        'Enter the amount to charge. A charge of nothing is a waiver — waive it instead.',
      )
      return
    }
    if (reasonDraft.trim() === '') {
      setFormError('Say why this differs from what the policy calculated.')
      return
    }
    setFormError(null)
    await run(() =>
      onConfirm({
        proposalId: adjusting.proposal_id!,
        amountMinor: minor,
        reason: reasonDraft.trim(),
      }),
    )
  }

  const submitWaiver = async () => {
    if (!waiving) return
    if (reasonDraft.trim() === '') {
      setFormError('Say why this charge is being waived.')
      return
    }
    setFormError(null)
    await run(() => onWaive({ proposalId: waiving.proposal_id!, reason: reasonDraft.trim() }))
  }

  const submitAssessment = async () => {
    const minor = parseMoneyToMinor(amountDraft, currency)
    if (incidentDraft === '') {
      setFormError('Choose the incident this assessment is about.')
      return
    }
    if (minor === null || minor <= 0) {
      setFormError('State the assessed amount.')
      return
    }
    if (notesDraft.trim() === '') {
      setFormError('Record what the assessment found.')
      return
    }
    setFormError(null)
    setAssessmentNotice(null)
    /*
     * Not through `run`, because the outcome has to be read from what came
     * back. `run`'s contract is unchanged for every other action: the dialog
     * closes only on success, and a refusal stays on screen with its reason.
     */
    setSubmitError(null)
    try {
      const assessment = await onAssessDamage({
        incidentId: incidentDraft,
        assessedAmountMinor: minor,
        assessmentNotes: notesDraft.trim(),
      })
      closeDialogs()
      setAssessmentNotice(
        assessment.customer_liable_minor > 0
          ? `Assessment recorded. ${money(assessment.customer_liable_minor)} is proposed as a customer charge and still has to be confirmed.`
          : `Assessment recorded for the full ${money(assessment.assessed_amount_minor)} assessed. The agreed protection covers it, so no customer charge was raised.`,
      )
    } catch (error) {
      // Never silently closed. The dialog stays, with the drafts intact and
      // the reason on screen.
      setSubmitError(toErrorMessage(error))
    }
  }

  /*
   * What can still be assessed.
   *
   * An incident drops out once it has a live proposal OR an assessment. The
   * second half is the correction: an assessment covered in full raises no
   * proposal, so `rows` never knew about it and the incident stayed on offer
   * — the one-assessment-per-incident rule then refused the second attempt,
   * correctly, but only after the reader had filled the form in again.
   */
  const assessable = incidents.filter(
    (incident) =>
      !assessedIncidentIds.includes(incident.id) &&
      !rows.some((row) => row.incident_id === incident.id && row.status !== 'waived'),
  )

  if (isLoading) {
    return (
      <Card id="return-charges">
        <CardHeader title="Charges from this return" />
        <CardBody>
          <p className="text-ink-muted inline-flex items-center gap-2 text-[0.8125rem]">
            <Spinner />
            Working out what this return comes to…
          </p>
        </CardBody>
      </Card>
    )
  }

  return (
    <Card id="return-charges">
      <CardHeader
        title="Charges from this return"
        description="Review charges arising from this return. Excess distance is calculated and posted automatically. Other proposed charges require staff confirmation before being added to the rental."
        actions={
          canDecide && canAssessDamage && damagePolicyAgreed ? (
            <Button
              size="sm"
              variant="secondary"
              leadingIcon={<ShieldAlert />}
              onClick={() => {
                closeDialogs()
                setAssessing(true)
              }}
            >
              Assess damage
            </Button>
          ) : null
        }
      />
      <CardBody className="space-y-4">
        {loadError ? (
          <Alert tone="critical" title="The charge review could not be read">
            {loadError}
          </Alert>
        ) : null}

        {/*
         * RC-UAT-003. Explicit success, naming which outcome happened. It
         * points at the Damage assessments section rather than at this one,
         * because an assessment that raised no charge is correctly absent
         * from the list below and a reader sent here would find nothing.
         */}
        {assessmentNotice ? (
          <Alert tone="positive" title="Damage assessment recorded">
            {assessmentNotice} It is shown in full under Damage assessments.
          </Alert>
        ) : null}

        {summary.undecided > 0 ? (
          <Alert
            tone="caution"
            title={
              summary.undecided === 1
                ? 'One charge needs a decision'
                : `${summary.undecided} charges need a decision`
            }
          >
            This rental cannot be completed until each one is confirmed or waived. None of these
            proposed charges is on the rental yet. Excess distance, where there is any, is posted
            automatically and is shown below as already posted.
          </Alert>
        ) : null}

        {rows.length === 0 ? (
          <p className="text-ink-subtle text-[0.8125rem]">
            This return produced no charges. The agreed policy calculated nothing and the distance
            engine posted nothing.
          </p>
        ) : (
          <ul className="divide-line divide-y">
            {rows.map((row) => {
              const status = chargeReviewStatus(row)
              const explanation = explainChargeReviewRow(row, {
                currency,
                locale,
                timeZone,
                distance,
              })
              const isOpen = expanded === row.entry_id
              return (
                <li key={row.entry_id} className="py-3">
                  <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-ink text-[0.8125rem] font-medium">
                          {chargeReviewCategoryLabel(row)}
                        </span>
                        <Badge tone={TONE[status.tone] ?? 'neutral'}>{status.label}</Badge>
                      </div>
                      <p className="text-ink-muted mt-0.5 text-[0.75rem]">{row.description}</p>
                      {row.decided_at ? (
                        <p className="text-ink-subtle mt-0.5 text-[0.6875rem]">
                          {row.status === 'waived' ? 'Waived by' : 'Decided by'}{' '}
                          {row.decided_by_name ?? 'a member of staff'} ·{' '}
                          {formatDateTime(new Date(row.decided_at), { locale, timeZone })}
                          {row.decision_reason ? ` · ${row.decision_reason}` : ''}
                        </p>
                      ) : null}
                    </div>

                    <div className="text-right">
                      <p
                        data-numeric=""
                        className={cn(
                          'text-[0.875rem] font-medium tabular-nums',
                          row.status === 'waived' ? 'text-ink-subtle line-through' : 'text-ink',
                        )}
                      >
                        {money(row.amount_minor)}
                      </p>
                      {row.tax_minor > 0 && row.status !== 'waived' ? (
                        <p className="text-ink-subtle text-[0.6875rem] tabular-nums">
                          + {money(row.tax_minor)} tax · {money(row.total_minor)} to the customer
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-expanded={isOpen}
                      onClick={() => setExpanded(isOpen ? null : row.entry_id)}
                    >
                      <ChevronDown
                        className={cn('size-3.5 transition-transform', isOpen && 'rotate-180')}
                        aria-hidden="true"
                      />
                      {isOpen ? 'Hide the detail' : 'Why this amount'}
                    </Button>

                    {status.needsDecision && canDecide ? (
                      <>
                        <Button
                          size="sm"
                          disabled={isDeciding}
                          onClick={() => void confirmAsProposed(row)}
                        >
                          Confirm {money(row.amount_minor)}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={isDeciding}
                          onClick={() => {
                            closeDialogs()
                            setAdjusting(row)
                            setAmountDraft('')
                          }}
                        >
                          Adjust
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={isDeciding}
                          onClick={() => {
                            closeDialogs()
                            setWaiving(row)
                          }}
                        >
                          Waive
                        </Button>
                      </>
                    ) : null}
                  </div>

                  {isOpen ? (
                    <div className="border-line bg-surface-muted mt-2 space-y-3 rounded-md border px-3 py-3">
                      <FactList title="What was recorded" facts={explanation.facts} />
                      <FactList title="What was agreed" facts={explanation.policy} />
                      <FactList title="How that comes to this" facts={explanation.calculation} />
                      {row.taxes.length > 0 ? (
                        <FactList
                          title="Tax"
                          facts={row.taxes.map((tax) => ({
                            label: `${tax.display_name} at ${(tax.rate_ppm / 10_000).toFixed(2)}%`,
                            value: money(tax.tax_minor),
                          }))}
                        />
                      ) : null}
                      {explanation.note ? (
                        <p className="text-ink-subtle text-[0.75rem]">{explanation.note}</p>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}

        {rows.length > 0 ? (
          <dl className="border-line space-y-1 border-t pt-3">
            {summary.undecided > 0 ? (
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-ink-muted text-[0.75rem]">
                  Proposed, not yet charged
                  {summary.proposedTaxMinor > 0 ? ' (with tax)' : ''}
                </dt>
                <dd data-numeric="" className="text-ink text-[0.8125rem] tabular-nums">
                  {money(summary.proposedMinor + summary.proposedTaxMinor)}
                </dd>
              </div>
            ) : null}
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-ink-muted text-[0.75rem]">Charged from this return, with tax</dt>
              <dd data-numeric="" className="text-ink text-[0.8125rem] font-medium tabular-nums">
                {money(summary.confirmedMinor + summary.postedMinor + summary.postedTaxMinor)}
              </dd>
            </div>
            {summary.waivedMinor > 0 ? (
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-ink-muted text-[0.75rem]">Waived</dt>
                <dd data-numeric="" className="text-ink-subtle text-[0.8125rem] tabular-nums">
                  {money(summary.waivedMinor)}
                </dd>
              </div>
            ) : null}
          </dl>
        ) : null}

        <p className="text-ink-subtle text-[0.75rem]">
          Confirming a charge puts it on the contract. It does not take a payment and does not
          deduct anything from the security deposit — both stay deliberate actions in Money.
        </p>
      </CardBody>

      {/* Adjust */}
      <Dialog
        open={adjusting !== null}
        onOpenChange={(open) => (open ? undefined : closeDialogs())}
      >
        <DialogContent
          title="Charge a different amount"
          description="The policy's figure and yours are both kept, and so is the reason they differ."
        >
          {adjusting ? (
            <div className="space-y-4">
              <p className="text-ink-muted text-[0.8125rem]">
                The agreed policy calculated {money(adjusting.amount_minor)} for{' '}
                {CHARGE_REVIEW_CATEGORY_LABELS[adjusting.source]}.
              </p>
              <Field label="Amount to charge" required>
                <Input
                  value={amountDraft}
                  onChange={(event) => setAmountDraft(event.target.value)}
                  placeholder={money(adjusting.amount_minor)}
                  inputMode="decimal"
                />
              </Field>
              <Field
                label="Why does it differ?"
                required
                hint="Kept on the charge, and on the proposal it came from."
              >
                <Textarea
                  rows={3}
                  value={reasonDraft}
                  onChange={(event) => setReasonDraft(event.target.value)}
                  placeholder="Gauge disputed at the desk; agreed half with the customer."
                />
              </Field>
              {formError ? <Alert tone="caution">{formError}</Alert> : null}
              {submitError ? (
                <Alert tone="critical" title="The charge was not posted">
                  {submitError}
                </Alert>
              ) : null}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button variant="secondary" onClick={closeDialogs}>
                  Cancel
                </Button>
                <Button isLoading={isDeciding} onClick={() => void submitAdjustment()}>
                  Post this charge
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Waive */}
      <Dialog open={waiving !== null} onOpenChange={(open) => (open ? undefined : closeDialogs())}>
        <DialogContent
          title="Waive this charge"
          description="Nothing is charged. The decision, the reason and who made it stay on the rental."
        >
          {waiving ? (
            <div className="space-y-4">
              <p className="text-ink-muted text-[0.8125rem]">
                {CHARGE_REVIEW_CATEGORY_LABELS[waiving.source]} · {money(waiving.amount_minor)}
              </p>
              <Field label="Why is it being waived?" required>
                <Textarea
                  rows={3}
                  value={reasonDraft}
                  onChange={(event) => setReasonDraft(event.target.value)}
                  placeholder="Vehicle was handed over below the agreed level; our error."
                />
              </Field>
              {formError ? <Alert tone="caution">{formError}</Alert> : null}
              {submitError ? (
                <Alert tone="critical" title="The waiver was not recorded">
                  {submitError}
                </Alert>
              ) : null}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button variant="secondary" onClick={closeDialogs}>
                  Keep the charge
                </Button>
                <Button isLoading={isDeciding} onClick={() => void submitWaiver()}>
                  Waive it
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Damage */}
      <Dialog open={assessing} onOpenChange={(open) => (open ? undefined : closeDialogs())}>
        <DialogContent
          title="Assess damage"
          /*
           * RC-UAT-003. The old sentence — "It becomes a proposed charge,
           * which still has to be confirmed" — was not true of the ordinary
           * case. Damage a customer bought cover against produces an
           * assessment and NO charge at all, and a reader told otherwise goes
           * looking for a charge that was never meant to exist.
           */
          description="Record the assessed damage for this incident. Any customer liability is calculated using the agreed protection terms. A customer charge is proposed only where an amount is payable, and must be confirmed separately."
        >
          <div className="space-y-4">
            {incidentsLoading ? (
              <p className="text-ink-muted inline-flex items-center gap-2 text-[0.8125rem]">
                <Spinner />
                Reading the incidents on this rental…
              </p>
            ) : assessable.length === 0 ? (
              <Alert tone="caution" title="There is nothing to assess">
                A damage charge is always about a reported incident. Report the damage as an
                incident on this rental first; an incident that already carries an assessment cannot
                take a second one.
              </Alert>
            ) : (
              <>
                <Field label="Which incident?" required>
                  <Select
                    value={incidentDraft}
                    onChange={(event) => setIncidentDraft(event.target.value)}
                    options={[
                      { value: '', label: 'Choose an incident' },
                      ...assessable.map((incident) => ({
                        value: incident.id,
                        label: `${incident.reference} · ${formatDateTime(
                          new Date(incident.occurred_at),
                          { locale, timeZone },
                        )}${incident.attachment_count === 0 ? ' · no evidence attached' : ''}`,
                      })),
                    ]}
                  />
                </Field>
                <Field
                  label="Assessed amount"
                  required
                  hint="What the damage is assessed at. Where the customer accepted protection, the agreed excess caps what they are charged."
                >
                  <Input
                    value={amountDraft}
                    onChange={(event) => setAmountDraft(event.target.value)}
                    inputMode="decimal"
                  />
                </Field>
                <Field label="What the assessment found" required>
                  <Textarea
                    rows={3}
                    value={notesDraft}
                    onChange={(event) => setNotesDraft(event.target.value)}
                    placeholder="Nearside front wing dented and scraped; quoted by the body shop."
                  />
                </Field>
              </>
            )}
            {formError ? <Alert tone="caution">{formError}</Alert> : null}
            {submitError ? (
              <Alert tone="critical" title="The assessment was not recorded">
                {submitError}
              </Alert>
            ) : null}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={closeDialogs}>
                Cancel
              </Button>
              <Button
                isLoading={isDeciding}
                disabled={assessable.length === 0}
                onClick={() => void submitAssessment()}
              >
                Record the assessment
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
