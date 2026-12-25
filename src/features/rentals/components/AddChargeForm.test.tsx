import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ADDABLE_CHARGE_KINDS, CHARGE_KIND_LABELS, CHARGE_KIND_PLACEHOLDERS } from '../pricing'

import { AddChargeForm } from './AddChargeForm'

const taxRows = vi.hoisted(() => ({
  data: [] as { tax_id: string; display_name: string; rate_ppm: number; archived_at: null }[],
}))

vi.mock('@/features/taxes/queries', () => ({
  useOrganizationTaxes: () => ({ data: taxRows.data, isLoading: false, isError: false }),
}))

describe('adding a charge to a contract', () => {
  it('shows an example that belongs to the kind that is selected', async () => {
    /*
     * Every kind but discount used to hint "Child seat". Having chosen
     * Cleaning, that reads as a field filled in with the wrong thing rather
     * than as an example, and the description is required — so the hint is the
     * only guidance the desk gets about what to write.
     */
    const user = userEvent.setup()
    render(<AddChargeForm currency="USD" onAdd={vi.fn()} />)

    const type = screen.getByLabelText('Type')
    const description = screen.getByLabelText('Description')

    for (const kind of ADDABLE_CHARGE_KINDS) {
      await user.selectOptions(type, kind)
      expect(description).toHaveAttribute('placeholder', CHARGE_KIND_PLACEHOLDERS[kind])
    }

    await user.selectOptions(type, 'discount')
    expect(description).toHaveAttribute('placeholder', CHARGE_KIND_PLACEHOLDERS.discount)
  })

  it('never offers an example that just repeats the name of the kind', () => {
    // An example that says "Cleaning" under a box labelled Cleaning teaches
    // nobody what the field is for.
    for (const kind of ADDABLE_CHARGE_KINDS) {
      expect(CHARGE_KIND_PLACEHOLDERS[kind].toLowerCase()).not.toBe(
        CHARGE_KIND_LABELS[kind].toLowerCase(),
      )
    }
  })

  it('keeps the example out of the charge it adds', async () => {
    // A placeholder is a hint, not a default. Submitting an empty description
    // has to be refused rather than quietly recorded as "Child seat".
    const user = userEvent.setup()
    const onAdd = vi.fn()
    render(<AddChargeForm currency="USD" onAdd={onAdd} />)

    await user.type(screen.getByLabelText('Amount'), '40.00')
    await user.click(screen.getByRole('button', { name: /Add charge/ }))

    expect(onAdd).not.toHaveBeenCalled()
    expect(screen.getByText('Say what this charge is for.')).toBeInTheDocument()
  })

  it('adds the charge the desk actually typed', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    render(<AddChargeForm currency="USD" onAdd={onAdd} />)

    await user.selectOptions(screen.getByLabelText('Type'), 'cleaning')
    await user.type(screen.getByLabelText('Description'), 'Interior valet')
    await user.type(screen.getByLabelText('Amount'), '40.00')
    await user.click(screen.getByRole('button', { name: /Add charge/ }))

    expect(onAdd).toHaveBeenCalledTimes(1)
    expect(onAdd.mock.calls[0]?.[0]).toMatchObject({
      kind: 'cleaning',
      description: 'Interior valet',
      amountMinor: 4000,
    })
  })

  /*
   * Protection is not a charge somebody types. It used to be offered here, and
   * it could never work: this form posts `quantity: 1`, while the database
   * requires an insurance charge to cover every billable day at the recorded
   * daily price. Any rental longer than a day was refused, and because that
   * refusal matched nothing in the error map it arrived as "Some of the values
   * entered are not valid. Check the highlighted fields." over a form with
   * nothing highlighted. The server rule is right and is untouched; the route
   * that could only ever reach it is gone.
   */
  it('does not offer protection as a charge somebody can type', () => {
    render(<AddChargeForm currency="USD" onAdd={vi.fn()} />)

    const type = screen.getByLabelText('Type')
    expect(within(type).queryByRole('option', { name: CHARGE_KIND_LABELS.insurance })).toBeNull()
    expect(ADDABLE_CHARGE_KINDS).not.toContain('insurance')
  })

  it('shows a useful domain error when posting a charge is refused', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn().mockRejectedValue({
      message: 'This Optional Product is committed because its service has begun.',
      code: '23514',
    })
    render(<AddChargeForm currency="USD" onAdd={onAdd} />)

    await user.selectOptions(screen.getByLabelText('Type'), 'cleaning')
    await user.type(screen.getByLabelText('Description'), 'Interior valet')
    await user.type(screen.getByLabelText('Amount'), '25.00')
    await user.click(screen.getByRole('button', { name: /Add charge/ }))

    expect(
      await screen.findByText(/committed and cannot be removed after service has started/i),
    ).toBeInTheDocument()
  })

  it('labels the additional charge selector clearly', () => {
    taxRows.data = [{ tax_id: 'gst', display_name: 'GST', rate_ppm: 130_000, archived_at: null }]
    render(<AddChargeForm currency="USD" onAdd={vi.fn()} />)
    expect(screen.getByText('Charge taxes')).toBeInTheDocument()
    expect(screen.getByText('Taxes applied to this additional charge.')).toBeInTheDocument()
    taxRows.data = []
  })

  it('stores a discount negative while the desk types a positive amount', async () => {
    // The signed column is an implementation detail nobody at a desk should
    // have to know about.
    const user = userEvent.setup()
    const onAdd = vi.fn()
    render(<AddChargeForm currency="USD" onAdd={onAdd} />)

    await user.selectOptions(screen.getByLabelText('Type'), 'discount')
    await user.type(screen.getByLabelText('Description'), 'Returning customer')
    await user.type(screen.getByLabelText('Amount'), '25.00')
    await user.click(screen.getByRole('button', { name: /Add charge/ }))

    expect(onAdd.mock.calls[0]?.[0]).toMatchObject({ amountMinor: -2500 })
  })

  it('reinitializes the next charge to the default taxes after an explicit exemption', async () => {
    const user = userEvent.setup()
    taxRows.data = [
      { tax_id: 'gst', display_name: 'GST', rate_ppm: 99_750, archived_at: null },
      { tax_id: 'vat', display_name: 'VAT', rate_ppm: 200_000, archived_at: null },
    ]
    const onAdd = vi.fn()
    render(<AddChargeForm currency="USD" onAdd={onAdd} />)
    await screen.findByRole('checkbox', { name: /GST/ })
    await user.click(screen.getByRole('button', { name: 'No taxes' }))
    await user.type(screen.getByLabelText('Description'), 'Untaxed administration')
    await user.type(screen.getByLabelText('Amount'), '50.00')
    await user.click(screen.getByRole('button', { name: /Add charge/ }))
    expect(onAdd.mock.calls[0]?.[0]).toMatchObject({ taxIds: [], isTaxable: false })
    await screen.findByRole('checkbox', { name: /GST/ })
    expect(screen.getByRole('checkbox', { name: /GST/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /VAT/ })).toBeChecked()
    expect(screen.getByRole('button', { name: /Add charge/ })).toBeEnabled()
    taxRows.data = []
  })
})
