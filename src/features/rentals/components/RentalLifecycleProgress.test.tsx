import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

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
      />,
    )

    expect(screen.getByText(/Primary driver not recorded/)).toBeInTheDocument()
    expect(screen.getByText(/Agreement not issued/)).toBeInTheDocument()
    expect(screen.getByText(/Deposit: No deposit required/)).toBeInTheDocument()
  })
})
