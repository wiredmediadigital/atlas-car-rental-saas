import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as BookingApi from '../api'
import type { PublicAgency, PublicVehicle } from '../api'

import { RequestForm } from './RequestForm'

const submitBookingRequest = vi.hoisted(() => vi.fn())

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof BookingApi>()
  return { ...actual, submitBookingRequest }
})

const AGENCY: PublicAgency = {
  name: 'Atlas Cars',
  phone: '+33 1 23 45 67 89',
  logoUrl: null,
  timeZone: 'Europe/Paris',
  currency: 'EUR',
  acceptsRequests: true,
}

const VEHICLE: PublicVehicle = {
  id: 'veh-1',
  make: 'Renault',
  model: 'Clio',
  year: 2024,
  category: 'Compact',
  transmission: 'manual',
  fuelType: 'petrol',
  seats: 5,
  doors: 5,
  bodyType: null,
  drivetrain: null,
  luggageCapacity: null,
  equipment: [],
  imageUrl: null,
  currency: 'EUR',
  dailyRateMinor: 4500,
  billableDays: 3,
  quotedTotalMinor: 13500,
  securityDepositMinor: null,
  isAvailable: true,
  pricingModel: 'daily',
  baseChargeMinor: 0,
  distanceRateMinor: 0,
  includedDistance: 0,
  distanceUnit: 'km',
}

const PERIOD = { from: '2027-03-01T09:00:00.000Z', to: '2027-03-04T09:00:00.000Z' }

function renderForm(onClose = vi.fn(), vehicle: PublicVehicle = VEHICLE) {
  render(
    <RequestForm
      agency={AGENCY}
      vehicle={vehicle}
      slug="atlas-cars"
      period={PERIOD}
      onClose={onClose}
    />,
  )
  return { onClose }
}

/** A van hired on a daily rate plus distance: $24 a day, $1.95 a kilometre. */
const USAGE_PRICED: PublicVehicle = {
  ...VEHICLE,
  pricingModel: 'daily_distance',
  dailyRateMinor: 2400,
  distanceRateMinor: 195,
  quotedTotalMinor: 7200,
  securityDepositMinor: null,
  billableDays: 3,
}

async function fillIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/your name/i), 'Grace Hopper')
  await user.type(screen.getByLabelText(/email/i), 'grace@example.test')
  await user.selectOptions(screen.getByLabelText(/phone country/i), 'FR')
  await user.type(screen.getByLabelText(/telephone/i), '06 12 34 56 78')
}

beforeEach(() => {
  submitBookingRequest.mockReset()
  submitBookingRequest.mockResolvedValue({ status: 'sent', reference: 'REQ-ABCD2345' })
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('what the form asks for', () => {
  it('asks for name, email and phone and nothing else', () => {
    renderForm()

    expect(screen.getByLabelText(/your name/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/telephone/i)).toBeInTheDocument()

    /*
     * An enquiry is not a hire. Pevvy holds identity documents behind a
     * verified second factor for people an agency has actually rented to;
     * asking a stranger for their licence on the strength of a question
     * nobody has answered yet would mean holding their papers for nothing.
     */
    for (const forbidden of [
      /date of birth/i,
      /licence|license/i,
      /passport/i,
      /identity|id number/i,
      /address/i,
      /post ?code/i,
      /card|payment/i,
    ]) {
      expect(screen.queryByLabelText(forbidden)).not.toBeInTheDocument()
    }
  })

  it('has no file input anywhere', () => {
    const { container } = render(
      <RequestForm
        agency={AGENCY}
        vehicle={VEHICLE}
        slug="atlas-cars"
        period={PERIOD}
        onClose={vi.fn()}
      />,
    )
    expect(container.querySelector('input[type="file"]')).toBeNull()
  })

  it('shows the car, the dates and the estimate while they type', () => {
    renderForm()
    expect(screen.getByRole('heading', { name: /request renault clio/i })).toBeInTheDocument()
    expect(screen.getByText(/135\.00|135,00/)).toBeInTheDocument()
  })

  it('carries a honeypot field hidden from assistive technology', () => {
    const { container } = render(
      <RequestForm
        agency={AGENCY}
        vehicle={VEHICLE}
        slug="atlas-cars"
        period={PERIOD}
        onClose={vi.fn()}
      />,
    )

    const honeypot = container.querySelector('input[name="company"]')
    expect(honeypot).not.toBeNull()
    // Out of the tab order, and inside a subtree hidden from screen readers:
    // no person is ever asked to fill it in.
    expect(honeypot).toHaveAttribute('tabindex', '-1')
    expect(honeypot?.closest('[aria-hidden="true"]')).not.toBeNull()
    // Queried by ROLE, not by label: role queries honour aria-hidden, which is
    // what a screen reader does. getByLabelText would find it and prove nothing.
    expect(screen.queryByRole('textbox', { name: /company/i })).not.toBeInTheDocument()
    // Not display:none, which the better scrapers already skip.
    // The standalone `hidden` class, not `overflow-hidden`: display:none is what
    // the better scrapers skip, and off-screen positioning is what they do not.
    expect(honeypot?.closest('div')?.className).not.toMatch(/(^|\s)hidden(\s|$)/)
  })
})

describe('sending it', () => {
  it('says the request is not confirmed and the car is not held', async () => {
    const user = userEvent.setup()
    renderForm()
    await fillIn(user)
    await user.click(screen.getByRole('button', { name: /send request/i }))

    expect(await screen.findByText(/your request has been sent/i)).toBeInTheDocument()
    expect(screen.getByText('REQ-ABCD2345')).toBeInTheDocument()

    // The sentence that keeps this honest: a renter who believes a car is
    // booked and arrives to find it gone was misled by this screen.
    const confirmation = screen.getByText(/not a confirmed booking/i)
    expect(confirmation).toBeInTheDocument()
    expect(confirmation.textContent).toMatch(/not held/i)
    expect(confirmation.textContent).toMatch(/estimate/i)
  })

  it('offers the telephone number for someone who needs an answer sooner', async () => {
    const user = userEvent.setup()
    renderForm()
    await fillIn(user)
    await user.click(screen.getByRole('button', { name: /send request/i }))

    await screen.findByText(/your request has been sent/i)
    expect(screen.getByRole('link', { name: '+33 1 23 45 67 89' })).toHaveAttribute(
      'href',
      'tel:+33123456789',
    )
  })

  it('sends the honeypot and the time the form was opened', async () => {
    const user = userEvent.setup()
    renderForm()
    await fillIn(user)
    await user.click(screen.getByRole('button', { name: /send request/i }))

    await screen.findByText(/your request has been sent/i)
    expect(submitBookingRequest).toHaveBeenCalledTimes(1)
    const sent = submitBookingRequest.mock.calls[0]![0] as Record<string, unknown>
    expect(sent).toMatchObject({
      slug: 'atlas-cars',
      vehicleId: 'veh-1',
      fullName: 'Grace Hopper',
      email: 'grace@example.test',
      company: '',
    })
    expect(typeof sent.startedAt).toBe('number')
  })

  it('sends the original phone, selected country and normalized E.164 identity', async () => {
    const user = userEvent.setup()
    renderForm()
    await fillIn(user)
    await user.click(screen.getByRole('button', { name: /send request/i }))

    await screen.findByText(/your request has been sent/i)
    const sent = submitBookingRequest.mock.calls[0]![0] as Record<string, unknown>
    expect(sent.phone).toBe('06 12 34 56 78')
    expect(sent.phoneCountryCode).toBe('FR')
    expect(sent.phoneE164).toBe('+33612345678')
    expect(sent.note).toBeNull()
  })

  it('refuses an invalid country-qualified phone before submission', async () => {
    const user = userEvent.setup()
    renderForm()
    await user.type(screen.getByLabelText(/your name/i), 'Grace Hopper')
    await user.type(screen.getByLabelText(/email/i), 'grace@example.test')
    await user.selectOptions(screen.getByLabelText(/phone country/i), 'FR')
    await user.type(screen.getByLabelText(/telephone/i), '+1 202 555 0100')
    await user.click(screen.getByRole('button', { name: /send request/i }))

    expect(submitBookingRequest).not.toHaveBeenCalled()
    expect(
      screen.getByText(/choose the phone country and enter a valid phone number/i),
    ).toBeInTheDocument()
  })
})

describe('when it fails', () => {
  it('keeps what was typed', async () => {
    // A form that empties itself asks somebody to type it all again to find
    // out whether the second attempt works any better.
    submitBookingRequest.mockResolvedValue({
      status: 'failed',
      message: 'That car is not available for those dates.',
    })
    const user = userEvent.setup()
    renderForm()

    await fillIn(user)
    await user.type(screen.getByLabelText(/anything the agency/i), 'Arriving late.')
    await user.click(screen.getByRole('button', { name: /send request/i }))

    expect(
      await screen.findByText(/that car is not available for those dates/i),
    ).toBeInTheDocument()
    expect(screen.getByLabelText(/your name/i)).toHaveValue('Grace Hopper')
    expect(screen.getByLabelText(/email/i)).toHaveValue('grace@example.test')
    expect(screen.getByLabelText(/anything the agency/i)).toHaveValue('Arriving late.')
    expect(screen.getByRole('button', { name: /send request/i })).toBeEnabled()
  })

  it('shows the message the server chose, not one of its own', async () => {
    submitBookingRequest.mockResolvedValue({
      status: 'failed',
      message: 'Please wait a little before sending another request.',
    })
    const user = userEvent.setup()
    renderForm()
    await fillIn(user)
    await user.click(screen.getByRole('button', { name: /send request/i }))

    expect(await screen.findByText(/please wait a little/i)).toBeInTheDocument()
  })
})

describe('leaving the form', () => {
  it('goes back to the cars', async () => {
    const user = userEvent.setup()
    const { onClose } = renderForm()
    await user.click(screen.getByRole('button', { name: /cancel/i }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

/**
 * The estimated distance (WP5A).
 *
 * A hire priced on a daily rate plus distance charges the estimate with the
 * contract and settles it against the odometer at return, so a request without
 * one cannot be confirmed. Every other model charges distance from the
 * odometer, where an estimate is a figure nobody is held to — so the page does
 * not ask for one, and says what the policy is instead.
 */
describe('a car hired by the day and by distance', () => {
  it('asks how far, and says what the figure is for', () => {
    renderForm(vi.fn(), USAGE_PRICED)
    expect(screen.getByLabelText(/how far will you drive/i)).toBeInTheDocument()
    expect(screen.getByText(/works out the real figure from the odometer/i)).toBeInTheDocument()
  })

  it('will not send without one, and says why', async () => {
    const user = userEvent.setup()
    renderForm(vi.fn(), USAGE_PRICED)
    await fillIn(user)
    await user.click(screen.getByRole('button', { name: /send request/i }))

    expect(submitBookingRequest).not.toHaveBeenCalled()
    expect(screen.getByText(/roughly how far you expect to drive/i)).toBeInTheDocument()
  })

  it('sends a deliberate zero', async () => {
    const user = userEvent.setup()
    submitBookingRequest.mockResolvedValue({ status: 'sent', reference: 'ABC123' })
    renderForm(vi.fn(), USAGE_PRICED)
    await fillIn(user)
    await user.type(screen.getByLabelText(/how far will you drive/i), '0')
    await user.click(screen.getByRole('button', { name: /send request/i }))

    expect(submitBookingRequest).toHaveBeenCalledWith(
      expect.objectContaining({ estimatedDistance: 0 }),
    )
  })

  it('shows what the estimate adds, before it is sent', async () => {
    const user = userEvent.setup()
    renderForm(vi.fn(), USAGE_PRICED)
    await user.type(screen.getByLabelText(/how far will you drive/i), '40')

    // 3 × €24 of hire, 40 × €1.95 of distance, €150 together.
    expect(screen.getByText('€72.00')).toBeInTheDocument()
    expect(screen.getByText('€78.00')).toBeInTheDocument()
    expect(screen.getByText('€150.00')).toBeInTheDocument()
    expect(screen.getByText(/may be higher or lower/i)).toBeInTheDocument()
  })

  it('sends the figure that was shown', async () => {
    const user = userEvent.setup()
    submitBookingRequest.mockResolvedValue({ status: 'sent', reference: 'ABC123' })
    renderForm(vi.fn(), USAGE_PRICED)
    await fillIn(user)
    await user.type(screen.getByLabelText(/how far will you drive/i), '40')
    await user.click(screen.getByRole('button', { name: /send request/i }))

    expect(submitBookingRequest).toHaveBeenCalledWith(
      expect.objectContaining({ estimatedDistance: 40 }),
    )
  })
})

describe('a car hired on any other model', () => {
  it('is not asked for an estimate at all', () => {
    renderForm()
    expect(screen.queryByLabelText(/how far will you drive/i)).not.toBeInTheDocument()
  })

  it('sends no estimate', async () => {
    const user = userEvent.setup()
    submitBookingRequest.mockResolvedValue({ status: 'sent', reference: 'ABC123' })
    renderForm()
    await fillIn(user)
    await user.click(screen.getByRole('button', { name: /send request/i }))

    expect(submitBookingRequest).toHaveBeenCalledWith(
      expect.objectContaining({ estimatedDistance: null }),
    )
  })

  it('states the distance policy of a starting-charge hire', () => {
    renderForm(vi.fn(), {
      ...VEHICLE,
      pricingModel: 'base_distance',
      dailyRateMinor: 0,
      baseChargeMinor: 2500,
      distanceRateMinor: 109,
      quotedTotalMinor: 2500,
      securityDepositMinor: null,
    })
    expect(screen.getByText(/charge above is for taking the car/i)).toBeInTheDocument()
    expect(screen.getByText(/worked out from the odometer/i)).toBeInTheDocument()
  })

  it('states the allowance of an included-distance hire', () => {
    renderForm(vi.fn(), {
      ...VEHICLE,
      pricingModel: 'daily_included',
      dailyRateMinor: 7500,
      distanceRateMinor: 35,
      includedDistance: 200,
      quotedTotalMinor: 15000,
      securityDepositMinor: null,
    })
    expect(screen.getByText(/includes 200 km a day/i)).toBeInTheDocument()
  })
})
