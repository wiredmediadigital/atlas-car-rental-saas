import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import type { RentalDamageAssessmentSummary } from '@/types/database'

import {
  damageAssessmentOutcome,
  damageAssessmentOutcomeLabel,
  damageChargeStatusLabel,
} from './damage-assessment'
import { DamageAssessments } from './components/DamageAssessments'

/**
 * RC-UAT-001, RC-UAT-002 — an assessment has to be visible, charge or no charge.
 *
 * THE DEFECT, and why no test caught it. $350 of damage was assessed on
 * RNT-2026-00065 against an agreed excess of $0.00. The database recorded it
 * correctly; `rental_damage_assessment_list` returned it correctly;
 * `fetchDamageAssessments` read it correctly. NOTHING CALLED ANY OF THAT.
 *
 * Every test that existed was a database test, and the database was never
 * wrong. An assessment with no customer liability raises no proposal by
 * design, so it appears in no charge review — and with no reader and no
 * section, it appeared nowhere at all. The owner submitted an assessment and
 * then could not find it on the rental, in the charges from the return, in
 * the financials or on the incident.
 *
 * These tests hold the surface that was missing. The §6 liability matrix is
 * asserted here at the presentation layer as well as in
 * `supabase/tests/damage-assessment.test.ts`, because the defect lived in the
 * gap between a correct record and a screen that read it.
 */

const BASE: RentalDamageAssessmentSummary = {
  id: 'assessment-1',
  incident_id: 'incident-1',
  incident_reference: 'INC-2026-00003',
  incident_description: 'Scratch on rear passenger door',
  assessed_amount_minor: 35_000,
  customer_liable_minor: 0,
  covered_by_protection_minor: 35_000,
  excess_minor: 0,
  capped_at_excess: true,
  protection_decision: 'accepted',
  assessment_notes: 'Paint damage, single panel, no structural harm.',
  assessed_at: '2026-12-29T10:00:00.000Z',
  assessed_by_name: 'Dana Osei',
  proposed_charge_id: null,
  proposed_charge_status: null,
  currency: 'USD',
}

function renderSection(assessments: RentalDamageAssessmentSummary[], isLoading = false) {
  return render(
    <MemoryRouter>
      <DamageAssessments
        assessments={assessments}
        isLoading={isLoading}
        currency="USD"
        locale="en-US"
        timeZone="UTC"
      />
    </MemoryRouter>,
  )
}

// ---------------------------------------------------------------------------
// The owner's case
// ---------------------------------------------------------------------------

describe('an assessment covered in full by the agreed protection', () => {
  it('is shown at all, which is the whole defect', () => {
    renderSection([BASE])

    expect(screen.getByRole('heading', { name: 'Damage assessments' })).toBeInTheDocument()
    expect(screen.getByText('INC-2026-00003')).toBeInTheDocument()
    expect(screen.getByText(/Scratch on rear passenger door/)).toBeInTheDocument()
  })

  it('keeps the full assessed amount, and does not reduce it to the liability', () => {
    renderSection([BASE])

    expect(screen.getByText('Assessed damage').parentElement).toHaveTextContent('$350.00')
    expect(screen.getByText('Customer liability').parentElement).toHaveTextContent('$0.00')
    expect(screen.getByText('Applicable excess').parentElement).toHaveTextContent('$0.00')
  })

  it('says in the owner acceptance wording that no charge was raised', () => {
    renderSection([BASE])

    expect(
      screen.getByText('Covered by agreed protection — no customer charge.'),
    ).toBeInTheDocument()
    expect(screen.getByText(/No charge was raised\./)).toBeInTheDocument()
  })

  it('records the terms it was decided under, and who decided it', () => {
    renderSection([BASE])

    expect(
      screen.getByText(/An accepted protection package, with a zero excess\./),
    ).toBeInTheDocument()
    expect(screen.getByText(/by Dana Osei/)).toBeInTheDocument()
    expect(screen.getByText('Paint damage, single panel, no structural harm.')).toBeInTheDocument()
  })

  it('links to the incident it assessed', () => {
    renderSection([BASE])

    expect(screen.getByRole('link', { name: 'INC-2026-00003' })).toHaveAttribute(
      'href',
      '/incidents/incident-1',
    )
  })

  it('shows no money as owed, proposed or deducted anywhere on the card', () => {
    renderSection([BASE])

    const card = screen.getByRole('heading', { name: 'Damage assessments' }).closest('div')!
    expect(within(card).queryByText(/deposit/i)).not.toBeInTheDocument()
    expect(within(card).queryByText(/awaiting confirmation/i)).not.toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// Absence is stated, never implied
// ---------------------------------------------------------------------------

describe('when there is nothing to show', () => {
  it('says so, rather than disappearing', () => {
    renderSection([])

    expect(screen.getByRole('heading', { name: 'Damage assessments' })).toBeInTheDocument()
    expect(screen.getByText('No damage has been assessed on this rental.')).toBeInTheDocument()
  })

  it('says it is still looking while it loads, so empty never means unknown', () => {
    renderSection([], true)

    expect(screen.getByText(/Looking for assessments/)).toBeInTheDocument()
    expect(
      screen.queryByText('No damage has been assessed on this rental.'),
    ).not.toBeInTheDocument()
  })
})

// ---------------------------------------------------------------------------
// The liability matrix, at the surface the owner reads
// ---------------------------------------------------------------------------

describe('what each outcome says', () => {
  const cases = [
    {
      name: 'covered damage, zero excess',
      figures: { assessed: 35_000, liable: 0, covered: 35_000, capped: true },
      outcome: 'covered_in_full' as const,
      says: 'Covered by agreed protection — no customer charge.',
    },
    {
      name: 'covered damage above the excess',
      figures: { assessed: 35_000, liable: 10_000, covered: 25_000, capped: true },
      outcome: 'capped_at_excess' as const,
      says: 'Customer liability limited to the agreed excess.',
    },
    {
      name: 'covered damage below the excess',
      figures: { assessed: 4_000, liable: 4_000, covered: 0, capped: false },
      outcome: 'charged_in_full' as const,
      says: 'Charged to the customer in full.',
    },
    {
      name: 'protection declined',
      figures: { assessed: 35_000, liable: 35_000, covered: 0, capped: false },
      outcome: 'charged_in_full' as const,
      says: 'Charged to the customer in full.',
    },
  ]

  it.each(cases)('reads $name correctly', ({ figures, outcome, says }) => {
    const assessment = {
      assessed_amount_minor: figures.assessed,
      customer_liable_minor: figures.liable,
      covered_by_protection_minor: figures.covered,
      capped_at_excess: figures.capped,
    }
    expect(damageAssessmentOutcome(assessment)).toBe(outcome)
    expect(damageAssessmentOutcomeLabel(outcome)).toBe(says)
  })

  it('never claims cover where protection absorbed nothing', () => {
    /*
     * "Covered by agreed protection" is a claim about commercial terms, not a
     * restatement of a zero. A zero liability with nothing absorbed says the
     * narrower true thing instead.
     */
    expect(
      damageAssessmentOutcome({
        assessed_amount_minor: 0,
        customer_liable_minor: 0,
        covered_by_protection_minor: 0,
      }),
    ).toBe('no_charge')
    expect(damageAssessmentOutcomeLabel('no_charge')).toBe('No customer charge.')
  })

  it('shows a positive liability against the charge it raised', () => {
    renderSection([
      {
        ...BASE,
        customer_liable_minor: 10_000,
        covered_by_protection_minor: 25_000,
        excess_minor: 10_000,
        proposed_charge_id: 'charge-1',
        proposed_charge_status: 'proposed',
      },
    ])

    expect(screen.getByText('Customer liability').parentElement).toHaveTextContent('$100.00')
    expect(
      screen.getByText(/A charge is proposed and still has to be confirmed\./),
    ).toBeInTheDocument()
  })
})

describe('the status of a charge an assessment raised', () => {
  it('names each one, and never shows a blank where a status would go', () => {
    expect(damageChargeStatusLabel(null)).toBe('No charge was raised.')
    expect(damageChargeStatusLabel('proposed')).toMatch(/still has to be confirmed/)
    expect(damageChargeStatusLabel('confirmed')).toMatch(/on the contract/)
    expect(damageChargeStatusLabel('waived')).toMatch(/waived/)
    // A status this build does not know is shown rather than swallowed.
    expect(damageChargeStatusLabel('reversed')).toBe('Charge status: reversed.')
  })
})
