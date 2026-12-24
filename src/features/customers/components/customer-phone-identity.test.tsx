import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { useDuplicateCheck } = vi.hoisted(() => ({ useDuplicateCheck: vi.fn() }))

vi.mock('../queries', () => ({ useDuplicateCheck }))

import { emptyCustomerForm, type CustomerFormInput, type CustomerFormValues } from '../schemas'

import { CustomerForm } from './CustomerForm'

/**
 * Wave 2's country-qualified telephone identity, against the customer screens
 * that worked before it.
 *
 * The agency this protects has customers entered years ago, several of them
 * sharing one landline, and none of them carrying a normalized identity. The
 * rule that a NEW customer needs a country-qualified number is right; applying
 * it to every save of every existing record would mean nobody could correct an
 * address without first remediating a telephone number, and would re-ask for a
 * separate-person declaration the agency already made.
 *
 * So each case here is one half of that line: what the contract must still
 * demand, and what it must leave alone.
 */

const legacy: CustomerFormInput = {
  ...emptyCustomerForm(),
  firstName: 'Amina',
  lastName: 'Benali',
  phone: '06 00 11 22 33',
  phoneCountryCode: '',
  city: 'Casablanca',
}

const identified: CustomerFormInput = {
  ...emptyCustomerForm(),
  firstName: 'Youssef',
  lastName: 'Idrissi',
  phone: '06 12 34 56 78',
  phoneCountryCode: 'MA',
  city: 'Rabat',
}

function renderForm(
  props: {
    defaultValues?: CustomerFormInput
    mode?: 'create' | 'edit'
    currentCustomerId?: string
    hasPhoneIdentity?: boolean
  } = {},
) {
  const onSubmit = vi.fn<(values: CustomerFormValues, decisions: unknown) => void>()
  render(
    <MemoryRouter>
      <CustomerForm submitLabel="Save" onSubmit={onSubmit} onCancel={() => undefined} {...props} />
    </MemoryRouter>,
  )
  return { onSubmit }
}

const save = () => screen.getByRole('button', { name: 'Save' })

describe('customer telephone identity: create against edit', () => {
  beforeEach(() => {
    useDuplicateCheck.mockReset().mockReturnValue({ data: [], isFetching: false })
  })

  it('demands a country-qualified number from a NEW customer', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm({ mode: 'create' })

    await user.type(screen.getByLabelText(/first name/i), 'Nadia')
    await user.type(screen.getByLabelText(/last name/i), 'Tazi')
    await user.click(save())

    await screen.findByText(/some fields need attention/i)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('lets an unrelated edit of a LEGACY record through without a telephone', async () => {
    /*
     * The regression this exists for: an address or a licence expiry corrected
     * on a customer entered before country-qualified identity existed. There
     * is nothing to validate and nothing to remediate.
     */
    const user = userEvent.setup()
    const { onSubmit } = renderForm({
      mode: 'edit',
      currentCustomerId: 'customer-1',
      hasPhoneIdentity: false,
      defaultValues: { ...legacy, phone: '' },
    })

    await user.clear(screen.getByLabelText(/^city/i))
    await user.type(screen.getByLabelText(/^city/i), 'Fès')
    await user.click(save())

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0]?.[0].phone).toBeNull()
    expect(onSubmit.mock.calls[0]?.[0].phoneCountryCode).toBeNull()
  })

  it('does not re-ask for a country when the number is untouched', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm({
      mode: 'edit',
      currentCustomerId: 'customer-2',
      hasPhoneIdentity: true,
      defaultValues: identified,
    })

    await user.type(screen.getByLabelText(/^address$/i), '12 Rue des Consuls')
    await user.click(save())

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0]?.[0].phone).toBe('06 12 34 56 78')
    expect(onSubmit.mock.calls[0]?.[0].phoneCountryCode).toBe('MA')
  })

  it('asks for the country when an ESTABLISHED identity number is changed', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm({
      mode: 'edit',
      currentCustomerId: 'customer-2',
      hasPhoneIdentity: true,
      defaultValues: { ...identified, phoneCountryCode: '' },
    })

    const phone = screen.getByLabelText(/^phone$/i)
    await user.clear(phone)
    await user.type(phone, '06 12 34 56 79')
    await user.click(save())

    await screen.findByText(/choose the country for the new number/i)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('leaves a LEGACY number editable without demanding a country for it', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm({
      mode: 'edit',
      currentCustomerId: 'customer-1',
      hasPhoneIdentity: false,
      defaultValues: legacy,
    })

    const phone = screen.getByLabelText(/^phone$/i)
    await user.clear(phone)
    await user.type(phone, '06 00 11 22 44')
    await user.click(save())

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0]?.[0].phoneCountryCode).toBeNull()
  })

  it('refuses a number that does not belong to the country chosen for it', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderForm({
      mode: 'edit',
      currentCustomerId: 'customer-2',
      hasPhoneIdentity: true,
      defaultValues: identified,
    })

    const phone = screen.getByLabelText(/^phone$/i)
    await user.clear(phone)
    await user.type(phone, '+1 202 555 0100')
    await user.click(save())

    await screen.findByText(/valid phone number for the selected country/i)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('never infers a telephone country from nationality, address or language', async () => {
    /*
     * A guessed country produces a confidently wrong E.164 identity, which is
     * worse than an absent one. Every other country-shaped fact on the record
     * is set here and the telephone country still comes out unchosen.
     */
    const user = userEvent.setup()
    const { onSubmit } = renderForm({
      mode: 'edit',
      currentCustomerId: 'customer-1',
      hasPhoneIdentity: false,
      defaultValues: {
        ...legacy,
        nationalityCountryCode: 'MA',
        countryCode: 'MA',
        preferredLocale: 'fr',
      },
    })

    await user.click(save())

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0]?.[0].phoneCountryCode).toBeNull()
    expect(onSubmit.mock.calls[0]?.[0].nationalityCountryCode).toBe('MA')
  })
})

describe('customer duplicate matching on the edit screen', () => {
  beforeEach(() => {
    useDuplicateCheck.mockReset().mockReturnValue({ data: [], isFetching: false })
  })

  const probe = () => useDuplicateCheck.mock.calls.at(-1)?.[0] as Record<string, unknown>

  it('excludes the customer being edited from their own matches', () => {
    renderForm({ mode: 'edit', currentCustomerId: 'customer-7', defaultValues: identified })

    expect(probe().excludeCustomerId).toBe('customer-7')
  })

  it('keeps the SECOND telephone number out of identity matching', async () => {
    const user = userEvent.setup()
    renderForm({ mode: 'edit', currentCustomerId: 'customer-1', defaultValues: legacy })

    await user.type(screen.getByLabelText(/second phone/i), '05 22 99 88 77')

    await waitFor(() => expect(probe().phone).toBe('06 00 11 22 33'))
    expect(probe().phone).not.toContain('05 22 99 88 77')
    expect(Object.keys(probe())).not.toContain('secondaryPhone')
  })

  it('does not ask an edit to re-declare a shared number as a different person', () => {
    /*
     * Three customers on one family landline is a decision this agency already
     * made. Editing one of them shows the matches and asks nothing: the
     * confirm-and-explain controls belong to creating a SEPARATE record.
     */
    useDuplicateCheck.mockReturnValue({
      data: [
        {
          customer_id: 'customer-9',
          display_name: 'Karim Benali',
          archived_at: null,
          match_reason: 'Same phone number',
          match_strength: 'weak',
        },
      ],
      isFetching: false,
    })

    renderForm({ mode: 'edit', currentCustomerId: 'customer-1', defaultValues: legacy })

    expect(screen.getByText('Karim Benali')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /different person/i })).toBeNull()
    expect(screen.getByText(/nothing has to be done about it here/i)).toBeInTheDocument()
  })

  it('still asks for one when a SEPARATE customer is being created', () => {
    useDuplicateCheck.mockReturnValue({
      data: [
        {
          customer_id: 'customer-9',
          display_name: 'Karim Benali',
          archived_at: null,
          match_reason: 'Same phone number',
          match_strength: 'weak',
        },
      ],
      isFetching: false,
    })

    renderForm({ mode: 'create' })

    expect(screen.getByRole('checkbox', { name: /different person/i })).toBeInTheDocument()
  })
})
