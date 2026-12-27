import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ProtectionDecision } from '../protection-decision'

/**
 * What an extension says about the customer's cover.
 *
 * An extension used to say nothing. A continuing protection charge appeared as
 * "<name> — extension", a line indistinguishable from a child seat, and a
 * rental with no cover said nothing at all -- so the one question a customer
 * actually asks when they keep a car longer ("am I still covered?") had no
 * answer on the screen where the desk answers it.
 *
 * The decision is the one recorded at hand-over. An extension reports it; it
 * never re-asks it and cannot change it in passing.
 */

type PreviewInput = { enabled: boolean }
type Mutation = { mutateAsync: (input: unknown) => Promise<void>; isPending: boolean }
type Conflicts = { data: unknown[]; isPending: boolean }
type Preview = { data?: unknown; isError: boolean; isFetching: boolean }

const { extendRental, periodConflicts, extensionPreview } = vi.hoisted(() => ({
  extendRental: vi.fn<() => Mutation>(),
  periodConflicts: vi.fn<() => Conflicts>(),
  extensionPreview: vi.fn<(input: PreviewInput) => Preview>(),
}))

vi.mock('../queries', () => ({
  useExtendRental: () => extendRental(),
  usePeriodConflicts: () => periodConflicts(),
  useRentalExtensionPreview: (input: PreviewInput) => extensionPreview(input),
}))
vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => ({ success: vi.fn(), error: vi.fn() }) }
})

import { ExtendDialog } from './ExtendDialog'

function preview(decision: ProtectionDecision, products: unknown[] = []) {
  return {
    quote_id: 'quote-1',
    current_starts_at: '2030-01-02T09:00:00Z',
    current_ends_at: '2030-01-05T09:00:00Z',
    proposed_ends_at: '2030-01-06T09:00:00Z',
    additional_billable_days: 1,
    current_total_minor: 38_180,
    revised_total_minor: 38_680,
    additional_hire_minor: 0,
    additional_gross_minor: 500,
    additional_products: products,
    currency: 'USD',
    protection_decision: decision,
    additional_tax_facts: { total_tax_minor: 0, components: [] },
  }
}

function renderDialog(decision: ProtectionDecision, products: unknown[] = []) {
  extensionPreview.mockReturnValue({
    data: preview(decision, products),
    isError: false,
    isFetching: false,
  })
  return render(
    <ExtendDialog
      open
      onOpenChange={vi.fn()}
      rentalId="rental-1"
      vehicleId="vehicle-1"
      currentEndsAt="2030-01-05T09:00:00.000Z"
      startsAt="2030-01-02T09:00:00.000Z"
      dailyRateMinor={11_000}
      currency="USD"
      locale="en-US"
      timeZone="UTC"
    />,
  )
}

const statement = () => screen.getByTestId('extension-protection')

beforeEach(() => {
  extendRental.mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  periodConflicts.mockReturnValue({ data: [], isPending: false })
})

describe('an extension reports the protection decision taken at hand-over', () => {
  it('says accepted cover continues across the extra days at the agreed rate', () => {
    renderDialog('accepted')

    expect(statement()).toHaveTextContent(/accepted for the full rental duration/i)
    expect(statement()).toHaveTextContent(
      /continues across the extra days at the agreed daily rate/i,
    )
  })

  it('says a declined rental gains no cover, and does not call it accepted', () => {
    renderDialog('declined')

    expect(statement()).toHaveTextContent(/offered and declined by the customer/i)
    expect(statement()).toHaveTextContent(/does not add cover/i)
    expect(statement()).not.toHaveTextContent(/continues across/i)
  })

  /*
   * The distinction the whole four-state decision exists for. "Not offered" and
   * "declined" must not read as the same sentence on a screen the desk reads
   * from with the customer in front of them.
   */
  it('keeps not-offered distinct from declined', () => {
    renderDialog('not_applicable')
    const notOffered = statement().textContent ?? ''
    expect(notOffered).toMatch(/not offered for this rental/i)
    expect(notOffered).not.toMatch(/declin/i)

    renderDialog('declined')
    expect(screen.getAllByTestId('extension-protection')[1]?.textContent).toMatch(/declin/i)
  })

  it('admits when nothing was recorded rather than inventing a decline', () => {
    renderDialog('not_recorded')

    expect(statement()).toHaveTextContent(/not recorded/i)
    expect(statement()).toHaveTextContent(/adds no cover/i)
    expect(statement()).not.toHaveTextContent(/declin/i)
  })
})

describe('a continuing protection charge is named as one', () => {
  const line = (lifecycle?: string) => ({
    line_id: 'line-1',
    description: 'Basic protection — extension',
    amount_minor: 2_500,
    pricing_basis: 'per_day',
    unit_price_minor: 2_500,
    quantity: 1,
    billable_days: 1,
    taxes: [],
    ...(lifecycle ? { lifecycle_class: lifecycle } : {}),
  })

  it('labels the line as vehicle protection when the server says what it is', () => {
    renderDialog('accepted', [line('full_duration_protection')])

    expect(screen.getByText(/· Vehicle protection/)).toBeInTheDocument()
  })

  it('leaves an ordinary product unlabelled', () => {
    renderDialog('accepted', [{ ...line('standard'), description: 'Child Seat — extension' }])

    expect(screen.queryByText(/· Vehicle protection/)).toBeNull()
  })

  /*
   * `rental_extension_preview` sends `lifecycle_class` since section 6c of
   * 20270123100000, but a quote issued before it does not, and the dialog must
   * not fall back on the description: "<name> — extension" would claim
   * protection for any product an agency happened to name with the word. Saying
   * nothing per line is the right failure -- the section statement above still
   * tells the desk what it needs.
   */
  it('says nothing per-line rather than guessing when the kind is absent', () => {
    renderDialog('accepted', [line()])

    expect(screen.queryByText(/· Vehicle protection/)).toBeNull()
    expect(statement()).toHaveTextContent(/continues across the extra days/i)
  })
})
