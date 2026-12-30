import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { RentalIncidentRow } from '@/features/incidents/api'
import { AppError } from '@/lib/supabase/errors'
import type { RentalChargeReviewRow, RentalDamageAssessmentRow } from '@/types/database'

/**
 * The return review, which is where a rental is actually closed.
 *
 * WHAT THESE TESTS ARE FOR. The dangerous failures are not visual. They are:
 * a charge posted that nobody agreed to, a charge posted twice, a waiver with
 * no reason behind it, and a proposal quietly forgotten when the rental is
 * completed. So most of what follows asserts what the screen does NOT offer —
 * no decision on something already posted, no submission without a reason —
 * and that every figure shown is the one that was handed to it rather than
 * one worked out again in the browser.
 */

vi.mock('@/features/workspace/workspace-context', () => ({
  useOrganization: () => ({ id: 'org-1', locale: 'en-US', time_zone: 'UTC' }),
}))

import { ReturnChargeReview, type ReturnChargeReviewProps } from './ReturnChargeReview'

const FUEL: RentalChargeReviewRow = {
  entry_id: 'proposal-fuel',
  entry_kind: 'proposal',
  proposal_id: 'proposal-fuel',
  line_item_id: null,
  source: 'fuel_shortfall',
  kind: 'fuel',
  status: 'proposed',
  description: 'Fuel returned 40 percentage points below the agreed level',
  quantity: '40',
  unit_amount_minor: 50,
  amount_minor: 2_000,
  tax_minor: 400,
  total_minor: 2_400,
  currency: 'USD',
  is_taxable: true,
  basis: {
    return_rule: 'full_to_full',
    expected_percent: 100,
    pickup_percent: 100,
    return_percent: 60,
    shortfall_percent: 40,
    tolerance_percent: 0,
    chargeable_percent: 40,
    per_percent_minor: 50,
  },
  taxes: [{ display_name: 'VAT', rate_ppm: 200_000, tax_minor: 400 }],
  incident_id: null,
  occurred_at: '2026-12-20T10:00:00.000Z',
  decided_at: null,
  decided_by_name: null,
  decision_reason: null,
  is_adjusted: false,
  is_automatic: false,
}

const LATE: RentalChargeReviewRow = {
  ...FUEL,
  entry_id: 'proposal-late',
  proposal_id: 'proposal-late',
  source: 'late_return',
  kind: 'late_return',
  description: 'Returned late: 3 hours beyond the agreed return',
  amount_minor: 3_000,
  tax_minor: 600,
  total_minor: 3_600,
  basis: {
    method: 'hourly',
    agreed_return_at: '2026-12-20T09:00:00.000Z',
    returned_at: '2026-12-20T11:35:00.000Z',
    original_return_at: '2026-12-18T09:00:00.000Z',
    extension_count: 2,
    late_minutes: 155,
    grace_minutes: 0,
    chargeable_minutes: 155,
    hourly_minor: 1_000,
    daily_minor: 0,
    cap_minor: null,
  },
  taxes: [{ display_name: 'VAT', rate_ppm: 200_000, tax_minor: 600 }],
}

const DISTANCE: RentalChargeReviewRow = {
  ...FUEL,
  entry_id: 'line-distance',
  entry_kind: 'posted',
  proposal_id: null,
  line_item_id: 'line-distance',
  source: 'distance',
  kind: 'distance',
  status: 'posted',
  description: '1100 km at 50 per km',
  amount_minor: 55_000,
  tax_minor: 11_000,
  total_minor: 66_000,
  basis: { distance_role: null, posted_at: '2026-12-20T11:40:00.000Z' },
  taxes: [{ display_name: 'VAT', rate_ppm: 200_000, tax_minor: 11_000 }],
  is_automatic: true,
}

const WAIVED: RentalChargeReviewRow = {
  ...FUEL,
  entry_id: 'proposal-waived',
  proposal_id: 'proposal-waived',
  status: 'waived',
  decided_at: '2026-12-20T12:00:00.000Z',
  decided_by_name: 'Dana Osei',
  decision_reason: 'Vehicle was handed over below the agreed level; our error',
  tax_minor: 0,
  total_minor: 2_000,
  taxes: [],
}

const CONFIRMED_ADJUSTED: RentalChargeReviewRow = {
  ...FUEL,
  entry_id: 'proposal-adjusted',
  proposal_id: 'proposal-adjusted',
  line_item_id: 'line-fuel',
  status: 'confirmed',
  amount_minor: 1_500,
  tax_minor: 300,
  total_minor: 1_800,
  decided_at: '2026-12-20T12:05:00.000Z',
  decided_by_name: 'Dana Osei',
  decision_reason: 'Gauge disputed at the desk',
  is_adjusted: true,
  taxes: [{ display_name: 'VAT', rate_ppm: 200_000, tax_minor: 300 }],
}

const INCIDENT: RentalIncidentRow = {
  id: 'incident-1',
  reference: 'INC-0007',
  incident_type: 'vehicle_damage',
  status: 'open',
  responsibility: 'customer',
  occurred_at: '2026-12-20T08:00:00.000Z',
  description: 'Nearside wing',
  attachment_count: 2,
}

/*
 * What the assessment call resolves with. The screen reads the SPLIT from it
 * to say which successful outcome happened, so a mock resolving `undefined`
 * would no longer be exercising the real contract.
 */
const COVERED_ASSESSMENT: RentalDamageAssessmentRow = {
  id: 'assessment-1',
  organization_id: 'org-1',
  rental_id: 'rental-1',
  incident_id: 'incident-1',
  assessed_amount_minor: 35000,
  currency: 'USD',
  protection_decision: 'accepted',
  excess_caps_liability: true,
  excess_minor: 0,
  customer_liable_minor: 0,
  covered_by_protection_minor: 35000,
  capped_at_excess: true,
  assessment_notes: 'Scratch on rear passenger door.',
  assessed_by: 'user-1',
  assessed_at: '2026-12-29T10:00:00.000Z',
  proposed_charge_id: null,
  created_at: '2026-12-29T10:00:00.000Z',
  updated_at: '2026-12-29T10:00:00.000Z',
}

const onConfirm = vi.fn<(input: unknown) => Promise<unknown>>()
const onWaive = vi.fn<(input: unknown) => Promise<unknown>>()
const onAssessDamage = vi.fn<(input: unknown) => Promise<RentalDamageAssessmentRow>>()

function renderReview(overrides: Partial<ReturnChargeReviewProps> = {}) {
  const props: ReturnChargeReviewProps = {
    rows: [FUEL],
    isLoading: false,
    loadError: null,
    currency: 'USD',
    locale: 'en-US',
    timeZone: 'UTC',
    canDecide: true,
    canAssessDamage: true,
    damagePolicyAgreed: true,
    incidents: [INCIDENT],
    incidentsLoading: false,
    isDeciding: false,
    assessedIncidentIds: [],
    onConfirm,
    onWaive,
    onAssessDamage,
    ...overrides,
  }
  return render(<ReturnChargeReview {...props} />)
}

beforeEach(() => {
  onConfirm.mockReset().mockResolvedValue(undefined)
  onWaive.mockReset().mockResolvedValue(undefined)
  onAssessDamage.mockReset().mockResolvedValue(COVERED_ASSESSMENT)
})

describe('what the desk is shown', () => {
  it('says plainly that nothing is charged yet, and how many decisions are owed', () => {
    renderReview({ rows: [FUEL, LATE] })

    expect(screen.getByText('2 charges need a decision')).toBeInTheDocument()
    expect(
      screen.getByText(/cannot be completed until each one is confirmed or waived/i),
    ).toBeInTheDocument()
  })

  /*
   * UAT P4. The section used to say "Nothing here is charged to the customer
   * until you say so", while excess distance was being posted automatically
   * the whole time. Both sentences below are the owner's wording.
   */
  it('separates what posts itself from what waits for a decision', () => {
    renderReview({ rows: [FUEL, DISTANCE] })

    expect(
      screen.getByText(
        /Excess distance is calculated and posted automatically\. Other proposed charges require staff confirmation before being added to the rental\./i,
      ),
    ).toBeInTheDocument()
    expect(
      screen.queryByText(/Nothing here is charged to the customer until you say so/i),
    ).toBeNull()
  })

  it('does not tell the desk nothing has been charged when distance already has', () => {
    renderReview({ rows: [FUEL, DISTANCE] })

    expect(
      screen.getByText(/None of these proposed charges is on the rental yet/i),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Nothing has been\s+charged to the customer yet/i)).toBeNull()
  })

  it('shows the amount, the tax and what the customer pays, as given', () => {
    renderReview()

    expect(screen.getByText('$20.00')).toBeInTheDocument()
    expect(screen.getByText(/\$4\.00 tax · \$24\.00 to the customer/)).toBeInTheDocument()
  })

  it('explains a fuel charge from the readings, without inventing a tank', async () => {
    const user = userEvent.setup()
    renderReview()
    await user.click(screen.getByRole('button', { name: /why this amount/i }))

    expect(screen.getByText('Fuel at collection')).toBeInTheDocument()
    // Twice: the level it went out at, and the level it was due back at.
    expect(screen.getAllByText('100%')).toHaveLength(2)
    expect(screen.getByText('60%')).toBeInTheDocument()
    expect(screen.getByText('40 × $0.50 = $20.00')).toBeInTheDocument()
    expect(screen.getByText(/does not assume a tank size/i)).toBeInTheDocument()
  })

  it('says a late charge was measured against the time the customer last agreed to', async () => {
    const user = userEvent.setup()
    renderReview({ rows: [LATE] })
    await user.click(screen.getByRole('button', { name: /why this amount/i }))

    // Once as the lateness observed, once as the lateness charged for.
    expect(screen.getAllByText('2 hours and 35 minutes')).toHaveLength(2)
    expect(
      screen.getByText(/after 2 authorized extensions.*not charged again as lateness/is),
    ).toBeInTheDocument()
  })

  it('shows a waived charge, struck through, with who waived it and why', () => {
    renderReview({ rows: [WAIVED] })

    // The badge on the row, and the line in the totals beneath it.
    expect(screen.getAllByText('Waived').length).toBeGreaterThan(0)
    expect(screen.getByText(/Waived by Dana Osei.*our error/s)).toBeInTheDocument()
  })

  it('marks an adjusted charge as adjusted and keeps the reason on screen', () => {
    renderReview({ rows: [CONFIRMED_ADJUSTED] })

    expect(screen.getByText('Confirmed, adjusted')).toBeInTheDocument()
    expect(screen.getByText(/Gauge disputed at the desk/)).toBeInTheDocument()
  })
})

describe('what it refuses to offer', () => {
  it('offers no decision on a charge the engine already posted', () => {
    renderReview({ rows: [DISTANCE] })

    expect(screen.getByText('Posted automatically')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^confirm/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^waive$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^adjust$/i })).not.toBeInTheDocument()
  })

  it('offers no decision on one already decided', () => {
    renderReview({ rows: [CONFIRMED_ADJUSTED, WAIVED] })

    expect(screen.queryByRole('button', { name: /^confirm/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^waive$/i })).not.toBeInTheDocument()
  })

  it('offers no decision at all to somebody who may not take one', () => {
    renderReview({ rows: [FUEL], canDecide: false })

    expect(screen.getByText('Needs a decision')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^confirm/i })).not.toBeInTheDocument()
  })

  it('offers damage assessment only to a manager, and only under an agreed policy', () => {
    const { unmount } = renderReview({ canAssessDamage: false })
    expect(screen.queryByRole('button', { name: /assess damage/i })).not.toBeInTheDocument()
    unmount()

    const second = renderReview({ damagePolicyAgreed: false })
    expect(screen.queryByRole('button', { name: /assess damage/i })).not.toBeInTheDocument()
    second.unmount()

    renderReview()
    expect(screen.getByRole('button', { name: /assess damage/i })).toBeInTheDocument()
  })

  it('never suggests that confirming collects money', () => {
    renderReview()
    expect(
      screen.getByText(
        /does not take a payment and does not deduct anything from the security deposit/i,
      ),
    ).toBeInTheDocument()
  })
})

describe('deciding', () => {
  it('confirms at the amount the policy calculated, with no reason required', async () => {
    const user = userEvent.setup()
    renderReview()

    await user.click(screen.getByRole('button', { name: /confirm \$20\.00/i }))

    expect(onConfirm).toHaveBeenCalledWith({
      proposalId: 'proposal-fuel',
      amountMinor: null,
      reason: null,
    })
  })

  it('will not adjust without both an amount and a reason', async () => {
    const user = userEvent.setup()
    renderReview()

    await user.click(screen.getByRole('button', { name: /^adjust$/i }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /post this charge/i }))
    expect(screen.getByText(/enter the amount to charge/i)).toBeInTheDocument()
    expect(onConfirm).not.toHaveBeenCalled()

    await user.type(within(dialog).getByLabelText(/amount to charge/i), '15')
    await user.click(within(dialog).getByRole('button', { name: /post this charge/i }))
    expect(screen.getByText(/say why this differs/i)).toBeInTheDocument()
    expect(onConfirm).not.toHaveBeenCalled()

    await user.type(within(dialog).getByLabelText(/why does it differ/i), 'Gauge disputed')
    await user.click(within(dialog).getByRole('button', { name: /post this charge/i }))

    await waitFor(() =>
      expect(onConfirm).toHaveBeenCalledWith({
        proposalId: 'proposal-fuel',
        amountMinor: 1_500,
        reason: 'Gauge disputed',
      }),
    )
  })

  it('treats an adjustment to nothing as a waiver and says so', async () => {
    const user = userEvent.setup()
    renderReview()

    await user.click(screen.getByRole('button', { name: /^adjust$/i }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText(/amount to charge/i), '0')
    await user.click(within(dialog).getByRole('button', { name: /post this charge/i }))

    expect(screen.getByText(/a charge of nothing is a waiver/i)).toBeInTheDocument()
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('will not waive without a reason', async () => {
    const user = userEvent.setup()
    renderReview()

    await user.click(screen.getByRole('button', { name: /^waive$/i }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /waive it/i }))
    expect(screen.getByText(/say why this charge is being waived/i)).toBeInTheDocument()
    expect(onWaive).not.toHaveBeenCalled()

    await user.type(within(dialog).getByLabelText(/why is it being waived/i), 'Our error')
    await user.click(within(dialog).getByRole('button', { name: /waive it/i }))

    await waitFor(() =>
      expect(onWaive).toHaveBeenCalledWith({
        proposalId: 'proposal-fuel',
        reason: 'Our error',
      }),
    )
  })

  it('shows the refusal where the decision was made, and keeps the dialog open', async () => {
    const user = userEvent.setup()
    onWaive.mockRejectedValue(new AppError('conflict', 'This charge was already confirmed.'))
    renderReview()

    await user.click(screen.getByRole('button', { name: /^waive$/i }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText(/why is it being waived/i), 'Our error')
    await user.click(within(dialog).getByRole('button', { name: /waive it/i }))

    expect(await screen.findByText(/already confirmed/i)).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('stops every button while a decision is in flight, so nothing is submitted twice', () => {
    renderReview({ rows: [FUEL, LATE], isDeciding: true })

    for (const button of screen.getAllByRole('button', { name: /^confirm/i })) {
      expect(button).toBeDisabled()
    }
    for (const button of screen.getAllByRole('button', { name: /^waive$/i })) {
      expect(button).toBeDisabled()
    }
  })
})

describe('assessing damage', () => {
  it('requires an incident, an amount and what the assessment found', async () => {
    const user = userEvent.setup()
    renderReview()

    await user.click(screen.getByRole('button', { name: /assess damage/i }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /record the assessment/i }))
    expect(screen.getByText(/choose the incident/i)).toBeInTheDocument()

    await user.selectOptions(within(dialog).getByLabelText(/which incident/i), 'incident-1')
    await user.click(within(dialog).getByRole('button', { name: /record the assessment/i }))
    expect(screen.getByText(/state the assessed amount/i)).toBeInTheDocument()

    await user.type(within(dialog).getByLabelText(/assessed amount/i), '250')
    await user.click(within(dialog).getByRole('button', { name: /record the assessment/i }))
    expect(screen.getByText(/record what the assessment found/i)).toBeInTheDocument()

    await user.type(within(dialog).getByLabelText(/what the assessment found/i), 'Wing dented')
    await user.click(within(dialog).getByRole('button', { name: /record the assessment/i }))

    await waitFor(() =>
      expect(onAssessDamage).toHaveBeenCalledWith({
        incidentId: 'incident-1',
        assessedAmountMinor: 25_000,
        assessmentNotes: 'Wing dented',
      }),
    )
  })

  it('warns when an incident carries no evidence, before the refusal does', async () => {
    const user = userEvent.setup()
    renderReview({ incidents: [{ ...INCIDENT, attachment_count: 0 }] })

    await user.click(screen.getByRole('button', { name: /assess damage/i }))
    expect(screen.getByText(/no evidence attached/i)).toBeInTheDocument()
  })

  it('offers no incident that has already been assessed', async () => {
    const user = userEvent.setup()
    renderReview({
      rows: [{ ...FUEL, source: 'damage_assessment', kind: 'damage', incident_id: 'incident-1' }],
    })

    await user.click(screen.getByRole('button', { name: /assess damage/i }))
    expect(screen.getByText(/there is nothing to assess/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /record the assessment/i })).toBeDisabled()
  })

  it('offers no incident that was assessed without producing a charge', async () => {
    /*
     * RC-UAT-001's second face. An assessment covered in full raises no
     * proposal, so `rows` never learns of it and the incident stayed on offer
     * afterwards. The database refuses the second attempt -- one assessment
     * per incident -- but only after the reader has filled the form in again.
     */
    const user = userEvent.setup()
    renderReview({ assessedIncidentIds: ['incident-1'] })

    await user.click(screen.getByRole('button', { name: /assess damage/i }))
    expect(screen.getByText(/there is nothing to assess/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /record the assessment/i })).toBeDisabled()
  })

  it('says the assessment was recorded and that no charge was raised', async () => {
    const user = userEvent.setup()
    renderReview()

    await user.click(screen.getByRole('button', { name: /assess damage/i }))
    await user.selectOptions(screen.getByLabelText(/which incident/i), 'incident-1')
    await user.type(screen.getByLabelText(/assessed amount/i), '350')
    await user.type(screen.getByLabelText(/what the assessment found/i), 'Scratch, one panel.')
    await user.click(screen.getByRole('button', { name: /record the assessment/i }))

    // The form closed on success and said nothing at all, so "recorded,
    // covered in full" and "nothing happened" looked identical.
    expect(await screen.findByText(/Damage assessment recorded/i)).toBeInTheDocument()
    expect(screen.getByText(/no customer charge was raised/i)).toBeInTheDocument()
    expect(screen.getByText(/\$350\.00 assessed/)).toBeInTheDocument()
  })

  it('says when an assessment did produce a charge awaiting confirmation', async () => {
    const user = userEvent.setup()
    onAssessDamage.mockResolvedValue({
      ...COVERED_ASSESSMENT,
      customer_liable_minor: 10_000,
      covered_by_protection_minor: 25_000,
      excess_minor: 10_000,
      proposed_charge_id: 'charge-1',
    })
    renderReview()

    await user.click(screen.getByRole('button', { name: /assess damage/i }))
    await user.selectOptions(screen.getByLabelText(/which incident/i), 'incident-1')
    await user.type(screen.getByLabelText(/assessed amount/i), '350')
    await user.type(screen.getByLabelText(/what the assessment found/i), 'Scratch, one panel.')
    await user.click(screen.getByRole('button', { name: /record the assessment/i }))

    expect(
      await screen.findByText(/\$100\.00 is proposed as a customer charge/),
    ).toBeInTheDocument()
    expect(screen.getByText(/still has to be confirmed/i)).toBeInTheDocument()
  })

  it('never closes the form silently when the assessment is refused', async () => {
    const user = userEvent.setup()
    onAssessDamage.mockRejectedValue(
      new AppError('conflict', 'This agency requires evidence before damage is charged.'),
    )
    renderReview()

    await user.click(screen.getByRole('button', { name: /assess damage/i }))
    await user.selectOptions(screen.getByLabelText(/which incident/i), 'incident-1')
    await user.type(screen.getByLabelText(/assessed amount/i), '350')
    await user.type(screen.getByLabelText(/what the assessment found/i), 'Scratch, one panel.')
    await user.click(screen.getByRole('button', { name: /record the assessment/i }))

    expect(
      await screen.findByText(/requires evidence before damage is charged/i),
    ).toBeInTheDocument()
    // Still open, with the drafts intact, and nothing claimed to have worked.
    expect(screen.getByLabelText(/which incident/i)).toBeInTheDocument()
    expect(screen.queryByText(/Damage assessment recorded/i)).not.toBeInTheDocument()
  })

  it('offers an incident again once its assessment was waived', async () => {
    const user = userEvent.setup()
    renderReview({
      rows: [
        {
          ...WAIVED,
          source: 'damage_assessment',
          kind: 'damage',
          incident_id: 'incident-1',
        },
      ],
    })

    await user.click(screen.getByRole('button', { name: /assess damage/i }))
    expect(screen.getByLabelText(/which incident/i)).toBeInTheDocument()
  })
})

describe('a return that produced nothing', () => {
  it('says so, rather than showing an empty table', () => {
    renderReview({ rows: [] })
    expect(screen.getByText(/this return produced no charges/i)).toBeInTheDocument()
  })
})
