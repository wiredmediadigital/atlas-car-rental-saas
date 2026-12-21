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
        amountDueMinor={2500}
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
        amountDueMinor={0}
        currency="USD"
      />,
    )

    expect(screen.getByText(/Primary driver not recorded/)).toBeInTheDocument()
    expect(screen.getByText(/Agreement not issued/)).toBeInTheDocument()
  })
})
