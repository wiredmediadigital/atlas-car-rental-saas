import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { RentalLifecycleProgress } from './RentalLifecycleProgress'

describe('advisory rental lifecycle progress', () => {
  it('shows four stages and keeps physical return independent of an outstanding balance', () => {
    render(
      <RentalLifecycleProgress
        status="active"
        hasCustomer
        hasPrimaryDriver
        hasAgreement
        pickedUpAt="2026-12-21T10:00:00Z"
        returnedAt="2026-12-21T12:00:00Z"
        paymentStatus="paid"
        amountDueMinor={2500}
        depositPosition={{
          required_minor: 30000,
          collected_minor: 30000,
          applied_minor: 0,
          refunded_minor: 0,
          held_minor: 30000,
          outstanding_minor: 0,
          release_pending_minor: 0,
          available_minor: 30000,
          settlement: 'held',
        }}
        currency="USD"
        onSelectTab={vi.fn()}
      />,
    )

    expect(screen.getByRole('list', { name: 'Rental progress' })).toBeInTheDocument()
    expect(screen.getByText('Reservation')).toBeInTheDocument()
    expect(screen.getByText('Preparation')).toBeInTheDocument()
    expect(screen.getByText('Checkout')).toBeInTheDocument()
    expect(screen.getByText('Return')).toBeInTheDocument()
    expect(screen.getByText('Vehicle returned')).toBeInTheDocument()
    expect(screen.getByText(/25\.00 remains due/)).toBeInTheDocument()
    expect(screen.getByText(/Payment: Paid/)).toBeInTheDocument()
    expect(screen.getByText(/Deposit: Held.*\$300\.00 held/)).toBeInTheDocument()
  })

  it('describes missing preparation facts without disabling lifecycle actions', () => {
    const onSelectTab = vi.fn()
    render(
      <RentalLifecycleProgress
        status="reserved"
        hasCustomer
        hasPrimaryDriver={false}
        hasAgreement={false}
        pickedUpAt={null}
        returnedAt={null}
        paymentStatus="unpaid"
        amountDueMinor={0}
        depositPosition={{
          required_minor: 0,
          collected_minor: 0,
          applied_minor: 0,
          refunded_minor: 0,
          held_minor: 0,
          outstanding_minor: 0,
          release_pending_minor: 0,
          available_minor: 0,
          settlement: 'not_required',
        }}
        currency="USD"
        onSelectTab={onSelectTab}
      />,
    )

    expect(screen.getByText(/Primary driver not recorded/)).toBeInTheDocument()
    expect(screen.getByText(/Agreement not issued/)).toBeInTheDocument()
    expect(screen.getByText(/Deposit: No deposit required/)).toBeInTheDocument()
    expect(screen.getByText('Preparation').closest('li')).toHaveTextContent('Current')
    expect(screen.getByText('Preparation').closest('li')).not.toHaveTextContent('Complete')
    screen.getByRole('button', { name: 'Open overview' }).click()
    expect(onSelectTab).toHaveBeenNthCalledWith(1, 'overview')
    screen.getByRole('button', { name: 'Review agreement' }).click()
    expect(onSelectTab).toHaveBeenNthCalledWith(2, 'documents')
    screen.getByRole('button', { name: 'Open handover' }).click()
    expect(onSelectTab).toHaveBeenNthCalledWith(3, 'inspections')
  })

  it('offers the existing return and financial views without treating settlement as a return gate', () => {
    const onSelectTab = vi.fn()
    render(
      <RentalLifecycleProgress
        status="active"
        hasCustomer
        hasPrimaryDriver
        hasAgreement
        pickedUpAt="2026-12-21T10:00:00Z"
        returnedAt={null}
        paymentStatus="unpaid"
        amountDueMinor={2500}
        depositPosition={{
          required_minor: 10000,
          collected_minor: 5000,
          applied_minor: 0,
          refunded_minor: 0,
          held_minor: 5000,
          outstanding_minor: 5000,
          release_pending_minor: 0,
          available_minor: 5000,
          settlement: 'partially_collected',
        }}
        currency="USD"
        onSelectTab={onSelectTab}
      />,
    )

    screen.getByRole('button', { name: 'Review return' }).click()
    screen.getByRole('button', { name: 'Review financials' }).click()
    expect(onSelectTab).toHaveBeenNthCalledWith(1, 'inspections')
    expect(onSelectTab).toHaveBeenNthCalledWith(2, 'financials')
  })

  it('does not turn unresolved preparation and deposit reads into negative facts', () => {
    const onRetryFacts = vi.fn()
    const onSelectTab = vi.fn()
    render(
      <RentalLifecycleProgress
        status="reserved"
        hasCustomer={false}
        hasPrimaryDriver={false}
        hasAgreement={false}
        pickedUpAt={null}
        returnedAt={null}
        paymentStatus="unpaid"
        amountDueMinor={0}
        depositPosition={{
          required_minor: 0,
          collected_minor: 0,
          applied_minor: 0,
          refunded_minor: 0,
          held_minor: 0,
          outstanding_minor: 0,
          release_pending_minor: 0,
          available_minor: 0,
          settlement: 'not_required',
        }}
        currency="USD"
        factsState="error"
        onRetryFacts={onRetryFacts}
        onSelectTab={onSelectTab}
      />,
    )

    expect(screen.getByText('Preparation details are unavailable.')).toBeInTheDocument()
    expect(screen.getByText(/Deposit details unavailable/)).toBeInTheDocument()
    expect(screen.queryByText(/Customer not recorded|Primary driver not recorded/)).toBeNull()
    expect(screen.queryByText(/No deposit required/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Retry rental details' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open overview' })).toBeNull()
  })
})

/*
 * W2-UAT-UX01. RNT-2026-00040 was completed, returned and paid in full, and
 * the tracker still showed "Preparation -- Next". The milestone had never been
 * recorded, so it could not be called complete; the fault was calling an
 * unrecorded past milestone the next thing to do.
 */
describe('a rental that has already finished', () => {
  const NO_DEPOSIT = {
    required_minor: 0,
    collected_minor: 0,
    applied_minor: 0,
    refunded_minor: 0,
    held_minor: 0,
    outstanding_minor: 0,
    release_pending_minor: 0,
    available_minor: 0,
    settlement: 'not_required' as const,
  }

  function renderCompleted(over: { hasAgreement?: boolean; status?: string } = {}) {
    return render(
      <RentalLifecycleProgress
        status={over.status ?? 'completed'}
        hasCustomer
        hasPrimaryDriver
        hasAgreement={over.hasAgreement ?? false}
        pickedUpAt="2026-12-20T09:00:00Z"
        returnedAt="2026-12-24T16:00:00Z"
        paymentStatus="paid"
        amountDueMinor={0}
        depositPosition={NO_DEPOSIT}
        currency="USD"
        onSelectTab={vi.fn()}
      />,
    )
  }

  it('never presents an unrecorded earlier milestone as the next action', () => {
    renderCompleted()
    const preparation = screen.getByText('Preparation').closest('li')
    expect(preparation).toHaveTextContent('Not recorded')
    expect(preparation).not.toHaveTextContent('Next')
    expect(preparation).not.toHaveTextContent('Current')
  })

  it('does not claim a milestone happened when nothing recorded it', () => {
    renderCompleted()
    const preparation = screen.getByText('Preparation').closest('li')
    expect(preparation).not.toHaveTextContent('Complete')
    // The truthful detail survives: the agreement is still reported missing.
    expect(screen.getByText(/Agreement not issued/)).toBeInTheDocument()
  })

  it('marks the milestones that were recorded complete', () => {
    renderCompleted({ hasAgreement: true })
    for (const stage of ['Reservation', 'Preparation', 'Checkout', 'Return']) {
      expect(screen.getByText(stage).closest('li')).toHaveTextContent('Complete')
    }
  })

  it('offers no preparation errand on a cancelled rental, and calls the gaps what they are', () => {
    render(
      <RentalLifecycleProgress
        status="cancelled"
        hasCustomer={false}
        hasPrimaryDriver={false}
        hasAgreement={false}
        pickedUpAt={null}
        returnedAt={null}
        paymentStatus="unpaid"
        amountDueMinor={0}
        depositPosition={NO_DEPOSIT}
        currency="USD"
        onSelectTab={vi.fn()}
      />,
    )
    for (const stage of ['Reservation', 'Preparation', 'Checkout', 'Return']) {
      const item = screen.getByText(stage).closest('li')
      expect(item).toHaveTextContent('Not applicable')
      expect(item).not.toHaveTextContent('Current')
      expect(item).not.toHaveTextContent('Next')
    }
    expect(screen.queryByRole('button', { name: 'Open overview' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Review agreement' })).toBeNull()
  })

  it('leaves a returned rental open until it is completed', () => {
    render(
      <RentalLifecycleProgress
        status="active"
        hasCustomer
        hasPrimaryDriver
        hasAgreement
        pickedUpAt="2026-12-20T09:00:00Z"
        returnedAt="2026-12-24T16:00:00Z"
        paymentStatus="unpaid"
        amountDueMinor={2500}
        depositPosition={NO_DEPOSIT}
        currency="USD"
        onSelectTab={vi.fn()}
      />,
    )
    // Physically back, financially open. Nothing here may read as terminal.
    expect(screen.getByText('Return').closest('li')).toHaveTextContent('Complete')
    expect(screen.queryByText('Not applicable')).toBeNull()
    expect(screen.getByText(/remains due/)).toBeInTheDocument()
  })

  it('calls a milestone the contract overtook unrecorded, not next, while it is still out', () => {
    render(
      <RentalLifecycleProgress
        status="active"
        hasCustomer
        hasPrimaryDriver
        hasAgreement={false}
        pickedUpAt="2026-12-20T09:00:00Z"
        returnedAt={null}
        paymentStatus="unpaid"
        amountDueMinor={0}
        depositPosition={NO_DEPOSIT}
        currency="USD"
        onSelectTab={vi.fn()}
      />,
    )
    expect(screen.getByText('Preparation').closest('li')).toHaveTextContent('Not recorded')
    // The vehicle is out and not back: that is the stage still in progress.
    expect(screen.getByText('Return').closest('li')).toHaveTextContent('Current')
  })
})
