import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  isLoading: false,
  isError: false,
}))

vi.mock('../queries', () => ({
  useOrganizationTaxes: () => ({
    data: state.rows,
    isLoading: state.isLoading,
    isError: state.isError,
  }),
}))

import { TaxSelectionControl } from './TaxSelectionControl'

const tax = (id: string, name: string, archived: string | null) => ({
  tax_id: id,
  organization_id: 'org-1',
  tax_code: id,
  display_name: name,
  rate_ppm: 200_000,
  registration_identifier: null,
  version: 1,
  effective_from: '2026-01-01',
  effective_to: null,
  archived_at: archived,
  active_tax_count: 1,
  legacy_compatible: true,
})

const ACTIVE_GST = tax('gst', 'GST', null)
const ACTIVE_VAT = tax('vat', 'VAT', null)
const ARCHIVED_LEGACY = tax('legacy', 'Legacy VAT', '2026-12-20T00:00:00Z')

function renderControl(selected: readonly string[] | null, onChange = vi.fn()) {
  render(<TaxSelectionControl selectedTaxIds={selected} onChange={onChange} />)
  return onChange
}

beforeEach(() => {
  state.rows = []
  state.isLoading = false
  state.isError = false
})

/*
 * W2-F03. The control rendered only active taxes while quietly carrying
 * whatever was already selected, so a product holding an archived tax showed
 * no sign of it, offered no control that could remove it, and resubmitted it
 * on every save — where the server refused the whole selection. The
 * administrator was locked out of correcting the configuration that was
 * blocking them.
 */
describe('an item that still carries an archived tax', () => {
  beforeEach(() => {
    state.rows = [ACTIVE_GST, ARCHIVED_LEGACY]
  })

  it('says which tax is archived instead of hiding it', () => {
    renderControl(['legacy'])
    expect(screen.getByText(/still carries an archived tax/i)).toBeInTheDocument()
    expect(screen.getAllByText(/Legacy VAT/).length).toBeGreaterThan(0)
  })

  it('offers a control that removes it', async () => {
    const user = userEvent.setup()
    const onChange = renderControl(['legacy'])

    const archived = screen.getByRole('checkbox', { name: /Legacy VAT/ })
    expect(archived).toBeChecked()
    await user.click(archived)

    expect(onChange).toHaveBeenCalledWith([])
  })

  it('keeps the active taxes selectable beside it', async () => {
    const user = userEvent.setup()
    const onChange = renderControl(['legacy'])

    await user.click(screen.getByRole('checkbox', { name: /GST/ }))
    expect(onChange).toHaveBeenCalledWith(['legacy', 'gst'])
  })

  /*
   * The hard case, and the one the report had not found: with a single active
   * tax the compact single-checkbox form was rendered and the "Select all" and
   * "No taxes" shortcuts were not, so an agency that had archived its way down
   * to one tax had no route out of the form at all.
   */
  it('does not fall back to the compact form that had no way out', () => {
    renderControl(['legacy'])
    expect(screen.getByRole('button', { name: /select all active/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /no taxes/i })).toBeInTheDocument()
    expect(screen.queryByText(/include in the tax base/i)).toBeNull()
  })

  it('drops the archived id when the operator chooses all active taxes', async () => {
    const user = userEvent.setup()
    const onChange = renderControl(['legacy'])

    await user.click(screen.getByRole('button', { name: /select all active/i }))
    expect(onChange).toHaveBeenCalledWith(['gst'])
  })
})

describe('an item carrying a tax this agency no longer has', () => {
  beforeEach(() => {
    state.rows = [ACTIVE_GST]
  })

  it('still gives the operator something to click', async () => {
    const user = userEvent.setup()
    const onChange = renderControl(['vanished'])

    expect(screen.getByText(/a tax this agency does not have/i)).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: /unavailable tax/i }))
    expect(onChange).toHaveBeenCalledWith([])
  })
})

describe('an ordinary selection', () => {
  it('keeps the compact form when one active tax is the whole story', () => {
    state.rows = [ACTIVE_GST]
    renderControl(['gst'])
    expect(screen.getByText(/include in the tax base/i)).toBeInTheDocument()
    expect(screen.queryByText(/archived/i)).toBeNull()
  })

  it('lists several active taxes with their shortcuts', async () => {
    const user = userEvent.setup()
    state.rows = [ACTIVE_GST, ACTIVE_VAT]
    const onChange = renderControl(['gst', 'vat'])

    await user.click(screen.getByRole('button', { name: /no taxes/i }))
    expect(onChange).toHaveBeenCalledWith([])
  })

  it('initializes an uninitialized form to the active taxes', () => {
    state.rows = [ACTIVE_GST, ACTIVE_VAT]
    const onChange = renderControl(null)
    expect(onChange).toHaveBeenCalledWith(['gst', 'vat'])
  })

  it('preserves an explicit no-tax decision rather than re-selecting', () => {
    state.rows = [ACTIVE_GST, ACTIVE_VAT]
    const onChange = renderControl([])
    expect(onChange).not.toHaveBeenCalled()
  })

  it('says so when the agency has configured no taxes at all', () => {
    state.rows = []
    renderControl([])
    expect(screen.getByText(/no configured taxes/i)).toBeInTheDocument()
  })

  /*
   * An agency can archive its last active tax. The form must still open, and
   * still let the operator detach what is left.
   */
  it('opens when every tax has been archived and one is still attached', () => {
    state.rows = [ARCHIVED_LEGACY]
    renderControl(['legacy'])
    expect(screen.getByText(/this agency has no active taxes/i)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Legacy VAT/ })).toBeInTheDocument()
  })
})
