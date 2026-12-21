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
