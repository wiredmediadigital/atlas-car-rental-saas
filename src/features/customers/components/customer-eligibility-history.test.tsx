import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { useCustomerEligibilityHistory, getSupabaseClient } = vi.hoisted(() => ({
  useCustomerEligibilityHistory: vi.fn(),
  getSupabaseClient: vi.fn(),
}))

vi.mock('../queries', () => ({ useCustomerEligibilityHistory }))
vi.mock('@/lib/supabase/client', () => ({ getSupabaseClient }))

import { fetchCustomerEligibilityHistory, type CustomerEligibilityHistoryEntry } from '../api'

import { CustomerEligibilityHistory } from './CustomerEligibilityHistory'

/**
 * The management record of a customer's rental eligibility, and who may read it.
 *
 * Two claims are being made here and both matter. The first is that the record
 * is visible at all: it has been written since the eligibility work shipped
 * and read by nothing, so a manager inheriting a Restricted customer saw a
 * badge and had to ask a colleague what had happened.
 *
 * The second is the authorization. `customer_eligibility_events` is narrowed
 * by RLS to managers and above, and the confidential management explanation is
 * the most sensitive thing on it. An interface that asked for the column and
 * then declined to paint it would have put it in the browser anyway, which is
 * why the column list itself is asserted below rather than only the markup.
 */

const entry = (over: Partial<CustomerEligibilityHistoryEntry> = {}) =>
  ({
    id: 'event-1',
    eventKind: 'status_change',
    previousState: 'can_rent',
    newState: 'restricted',
    reasonCategory: 'conduct',
    reason: 'Repeated late returns without contact',
    confidentialExplanation: null,
    relatedRentalReference: null,
    relatedIncidentReference: null,
    reviewOn: null,
    actorId: 'user-1',
    createdAt: '2027-01-14T09:30:00Z',
    ...over,
  }) satisfies CustomerEligibilityHistoryEntry

function renderHistory(
  props: { canViewHistory: boolean; canViewConfidential: boolean },
  entries: CustomerEligibilityHistoryEntry[] = [entry()],
) {
  useCustomerEligibilityHistory.mockReturnValue({
    data: entries,
    isPending: false,
    isError: false,
    error: null,
  })

  return render(
    <CustomerEligibilityHistory
      customerId="customer-1"
      actorNames={new Map([['user-1', 'Salma Idrissi']])}
      locale="en-GB"
      timeZone="UTC"
      {...props}
    />,
  )
}

describe('the eligibility history panel', () => {
  beforeEach(() => {
    useCustomerEligibilityHistory.mockReset()
  })

  it('shows the transition, the reason and who decided it', () => {
    renderHistory({ canViewHistory: true, canViewConfidential: true })

    expect(screen.getByText('Can rent')).toBeInTheDocument()
    expect(screen.getByText('Restricted')).toBeInTheDocument()
    expect(screen.getByText(/repeated late returns/i)).toBeInTheDocument()
    expect(screen.getByText(/salma idrissi/i)).toBeInTheDocument()
    expect(screen.getByText(/14 Jan 2027/)).toBeInTheDocument()
  })

  it('carries the review date and the related rental and incident', () => {
    renderHistory({ canViewHistory: true, canViewConfidential: true }, [
      entry({
        reasonCategory: 'incident',
        relatedRentalReference: 'RNT-2027-00014',
        relatedIncidentReference: 'INC-2027-0003',
        reviewOn: '2027-04-01',
      }),
    ])

    expect(screen.getByText(/RNT-2027-00014/)).toBeInTheDocument()
    expect(screen.getByText(/INC-2027-0003/)).toBeInTheDocument()
    expect(screen.getByText(/Review on 01 Apr 2027/)).toBeInTheDocument()
  })

  it('offers no way to edit or delete a recorded decision', () => {
    /*
     * Append-only in the schema, and append-only on the screen. A correction
     * is a further decision; an edit affordance here would be a promise the
     * database refuses to keep.
     */
    renderHistory({ canViewHistory: true, canViewConfidential: true })

    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByText(/cannot be edited or removed/i)).toBeInTheDocument()
  })

  it('shows the confidential explanation to management', () => {
    renderHistory({ canViewHistory: true, canViewConfidential: true }, [
      entry({ confidentialExplanation: 'Named in an insurer referral' }),
    ])

    expect(screen.getByText(/named in an insurer referral/i)).toBeInTheDocument()
    expect(screen.getByText(/management only/i)).toBeInTheDocument()
  })

  it('renders nothing at all, and asks for nothing, for ordinary staff', () => {
    useCustomerEligibilityHistory.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: false,
      error: null,
    })

    const { container } = render(
      <CustomerEligibilityHistory
        customerId="customer-1"
        canViewHistory={false}
        canViewConfidential={false}
        actorNames={new Map()}
        locale="en-GB"
        timeZone="UTC"
      />,
    )

    expect(container).toBeEmptyDOMElement()
    expect(useCustomerEligibilityHistory).toHaveBeenCalledWith('customer-1', {
      enabled: false,
      includeConfidential: false,
    })
  })

  it('keeps an entry readable when the actor has since left the agency', () => {
    renderHistory({ canViewHistory: true, canViewConfidential: true }, [
      entry({ actorId: 'user-gone' }),
    ])

    expect(screen.getByText(/a former member of the team/i)).toBeInTheDocument()
  })
})

describe('what the eligibility history asks the server for', () => {
  function stubClient(rows: unknown) {
    const selected: string[] = []
    const builder = (table: string) => {
      const chain: Record<string, unknown> = {}
      const self = () => chain
      Object.assign(chain, {
        eq: self,
        order: self,
        in: () => Promise.resolve({ data: [], error: null }),
        limit: () =>
          Promise.resolve({
            data: table === 'customer_eligibility_events' ? rows : [],
            error: null,
          }),
      })
      return chain
    }

    getSupabaseClient.mockReturnValue({
      from: (table: string) => ({
        select: (columns: string) => {
          selected.push(columns)
          return builder(table)
        },
      }),
    })

    return selected
  }

  beforeEach(() => {
    getSupabaseClient.mockReset()
  })

  it('does not request the confidential column for a role that may not read it', async () => {
    const selected = stubClient([])

    await fetchCustomerEligibilityHistory('customer-1', { includeConfidential: false })

    expect(selected[0]).not.toContain('confidential_explanation')
  })

  it('requests it for management', async () => {
    const selected = stubClient([])

    await fetchCustomerEligibilityHistory('customer-1', { includeConfidential: true })

    expect(selected[0]).toContain('confidential_explanation')
  })

  it('withholds a confidential explanation that arrives anyway', async () => {
    /*
     * Belt and braces against a cached or hand-rolled response: the flag
     * decides what is returned, not what the server happened to send.
     */
    stubClient([
      {
        id: 'event-1',
        event_kind: 'status_change',
        previous_state: 'can_rent',
        new_state: 'flagged',
        reason_category: 'conduct',
        reason: 'Late return',
        confidential_explanation: 'Insurer referral',
        actor_id: 'user-1',
        created_at: '2027-01-14T09:30:00Z',
      },
    ])

    const entries = await fetchCustomerEligibilityHistory('customer-1', {
      includeConfidential: false,
    })

    expect(entries).toHaveLength(1)
    expect(entries[0]?.confidentialExplanation).toBeNull()
    expect(entries[0]?.reason).toBe('Late return')
  })
})
