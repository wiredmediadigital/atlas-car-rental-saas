import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { CreditPlan, InvoiceRow } from '../api'

const preview = vi.hoisted(() => vi.fn())
vi.mock('../api', () => ({ previewCredit: preview }))

import { CreditLines } from './CreditLines'

const invoice = {
  id: 'invoice-1',
  document_number: 'INV-1',
  currency: 'USD',
  total_minor: 12_000,
  credited_minor: 0,
} as InvoiceRow

const plan: CreditPlan = {
  available: [
    {
      line_item_id: 'line-1',
      description: 'GPS Navigation',
      original_minor: 1_000,
      remaining_minor: 1_000,
      components: [],
    },
  ],
  allocations: [],
  previous_minor: 0,
  net_minor: 12_000,
  tax_minor: 0,
  gross_minor: 12_000,
  settlement_preview: {
    original_charges_minor: 12_000,
    existing_customer_credits_minor: 0,
    current_obligation_minor: 12_000,
    credit_minor: 12_000,
    revised_obligation_minor: 0,
    payments_minor: 12_000,
    outstanding_minor: 0,
    customer_credit_minor: 12_000,
  },
}

describe('credit scope selection', () => {
  it('makes full remaining credit an explicit choice and disables an empty selected scope', async () => {
    preview.mockResolvedValue(plan)
    const user = userEvent.setup()
    render(<CreditLines invoice={invoice} onIssue={vi.fn()} pending={false} onClose={vi.fn()} />)

    expect(await screen.findByRole('radio', { name: 'Entire remaining invoice' })).toBeChecked()
    await user.type(screen.getByLabelText('Reason'), 'Customer concession')
    // T-15: the button becomes enabled on a re-render that follows the typing,
    // so the assertion is retried rather than taken once. It is the same
    // assertion -- `toBeEnabled`, on the same button -- and it still fails if
    // the button never enables. What it no longer does is depend on the test
    // runner being slower than React, which is how it passed locally at ~900ms
    // and failed in CI at 168ms on a commit that had not touched this file.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Credit entire remaining invoice' })).toBeEnabled(),
    )
    expect(screen.getByText(/revised customer obligation/i).parentElement?.textContent).toContain(
      '$0.00',
    )
    expect(screen.getByText(/available customer credit/i).parentElement?.textContent).toContain(
      '$120.00',
    )

    await user.click(screen.getByRole('radio', { name: 'Selected charges' }))

    expect(screen.getByText(/select a charge to preview a partial credit/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Issue selected credit' })).toBeDisabled()
  })
})
