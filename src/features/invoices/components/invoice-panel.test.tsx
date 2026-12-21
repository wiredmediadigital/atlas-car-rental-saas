import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ToastProvider } from '@/components/ui'

import type { RentalInvoicePosition } from '@/types/database'

import type { InvoiceRow } from '../api'

/**
 * What the desk is shown, and what it is not offered.
 *
 * Two of these matter beyond the rendering. A draft must not display a
 * number, because a number printed before it is taken is a number somebody
 * writes down and then cannot find. And the correction controls must not
 * appear for a role that cannot use them: the database refuses, correctly,
 * but a button that exists only to produce an error is worse than no button.
 */

vi.mock('../api', () => ({
  previewCredit: () => Promise.reject(new Error('Historical tax attribution unavailable.')),
}))
const issueMutate = vi.fn()
const reissueMutate = vi.fn()
const creditMutate = vi.fn()
let replacementPreview: {
  data?: Record<string, unknown>
  isPending?: boolean
  isError?: boolean
  error?: Error
  refetch?: () => Promise<unknown>
} = {}

vi.mock('../queries', () => ({
  useRentalInvoices: () => ({ data: invoices, isPending: false }),
  useIssueInvoice: () => ({ mutateAsync: issueMutate, isPending: false }),
  useVoidInvoice: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCreditInvoice: () => ({ mutateAsync: creditMutate, isPending: false }),
  useInvoicePosition: () => ({ data: position, isPending: false }),
  useInvoiceReissuePreview: () => replacementPreview,
  useReissueInvoice: () => ({ mutateAsync: reissueMutate, isPending: false }),
}))

let invoices: InvoiceRow[] = []

/**
 * Where the rental stands against its document.
 *
 * `current` by default, because most of these cases are about rendering a
 * document rather than about the two having drifted. The drift cases set it
 * deliberately.
 */
let position: RentalInvoicePosition | undefined = undefined

function makePosition(overrides: Partial<RentalInvoicePosition> = {}): RentalInvoicePosition {
  return {
    rental_id: 'rental-1',
    currency: 'EUR',
    rental_total_minor: 24000,
    live_invoice_id: 'invoice-1',
    live_invoice_number: 'INV-00042',
    live_invoice_issued_at: '2041-03-01T10:00:00Z',
    invoiced_total_minor: 24000,
    credited_minor: 0,
    net_invoiced_minor: 24000,
    difference_minor: 0,
    state: 'current',
    amendments_since: 0,
    extensions_since: 0,
    charges_added_minor: 0,
    distance_reconciled: false,
    ...overrides,
  }
}

function makeInvoice(overrides: Partial<InvoiceRow> = {}): InvoiceRow {
  return {
    id: 'invoice-1',
    organization_id: 'org-1',
    rental_id: 'rental-1',
    kind: 'invoice',
    status: 'issued',
    document_number: 'INV-00042',
    credits_invoice_id: null,
    version: 1,
    snapshot: {},
    currency: 'EUR',
    subtotal_minor: 20000,
    discount_minor: 0,
    tax_minor: 4000,
    total_minor: 24000,
    tax_rate_bps: 2000,
    tax_label: 'VAT',
    deposit_held_minor: 0,
    issue_idempotency_key: null,
    issued_at: '2041-03-01T10:00:00Z',
    issued_by: null,
    voided_at: null,
    voided_by: null,
    void_reason: null,
    created_by: null,
    created_at: '2041-03-01T10:00:00Z',
    updated_at: '2041-03-01T10:00:00Z',
    ...overrides,
  }
}

async function renderPanel(props: Partial<Record<string, unknown>> = {}) {
  const { InvoicePanel } = await import('./InvoicePanel')
  return render(
    <ToastProvider>
      <InvoicePanel
        rentalId="rental-1"
        canIssue
        canCorrect
        locale="en"
        timeZone="UTC"
        {...(props as Record<string, never>)}
      />
    </ToastProvider>,
  )
}

describe('the invoice panel', () => {
  it('invites the desk to issue one when there is none', async () => {
    invoices = []
    await renderPanel()

    expect(screen.getByText(/No invoice yet/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Issue invoice/i })).toBeInTheDocument()
  })

  it('shows an issued invoice by its number and total', async () => {
    invoices = [makeInvoice()]
    await renderPanel()

    expect(screen.getByText('INV-00042')).toBeInTheDocument()
    expect(screen.getByText(/240\.00/)).toBeInTheDocument()
    expect(screen.getByText('Issued')).toBeInTheDocument()
  })

  it('shows a draft as a draft, with no number', async () => {
    invoices = [makeInvoice({ status: 'draft', document_number: null, issued_at: null })]
    await renderPanel()

    expect(screen.getByText('Draft')).toBeInTheDocument()
    expect(screen.getByText(/Not yet numbered/)).toBeInTheDocument()
    expect(screen.queryByText(/INV-/)).not.toBeInTheDocument()
  })

  it('offers no PDF for a draft, because there is no document yet', async () => {
    invoices = [makeInvoice({ status: 'draft', document_number: null, issued_at: null })]
    await renderPanel()

    expect(screen.queryByRole('button', { name: /PDF/i })).not.toBeInTheDocument()
  })

  it('marks a voided invoice and keeps its number on screen', async () => {
    invoices = [
      makeInvoice({
        status: 'void',
        voided_at: '2041-03-02T10:00:00Z',
        void_reason: 'Wrong customer',
      }),
    ]
    await renderPanel()

    expect(screen.getByText('Voided')).toBeInTheDocument()
    expect(screen.getByText('INV-00042')).toBeInTheDocument()
    expect(screen.getByText(/Wrong customer/)).toBeInTheDocument()
  })

  it('names a credit note as one', async () => {
    invoices = [
      makeInvoice({
        id: 'note-1',
        kind: 'credit_note',
        document_number: 'CRN-00003',
        credits_invoice_id: 'invoice-1',
      }),
    ]
    await renderPanel()

    expect(screen.getByText('Credit note')).toBeInTheDocument()
    expect(screen.getByText('CRN-00003')).toBeInTheDocument()
  })
})

describe('what a role is not offered', () => {
  it('hides issuing from somebody who cannot issue', async () => {
    invoices = []
    await renderPanel({ canIssue: false, unavailableReason: 'Your role cannot issue invoices.' })

    expect(screen.queryByRole('button', { name: /Issue invoice/i })).not.toBeInTheDocument()
    expect(screen.getByText('Invoice already issued')).toBeInTheDocument()
    expect(screen.getByText(/Your role cannot issue invoices/i)).toBeInTheDocument()
  })

  it('shows the remaining creditable amount and explains that rental charges stay unchanged', async () => {
    const user = userEvent.setup()
    invoices = [makeInvoice({ credited_minor: 6000, tax_minor: 0, tax_rate_bps: 0 })]
    await renderPanel()

    await user.click(screen.getByRole('button', { name: /^Credit$/i }))

    expect(screen.getByText(/reduces the net invoiced amount/i)).toBeInTheDocument()
    expect(screen.getByText(/underlying rental charges remain unchanged/i)).toBeInTheDocument()
    expect(screen.getByText(/Remaining creditable amount:.*180\.00/i)).toBeInTheDocument()
    expect(
      screen.getByText(/Leave blank to credit the remaining creditable invoice amount/i),
    ).toBeInTheDocument()
  })

  it('rejects a credit amount above the remaining creditable amount before mutation', async () => {
    const user = userEvent.setup()
    creditMutate.mockReset()
    invoices = [makeInvoice({ credited_minor: 6000, tax_minor: 0, tax_rate_bps: 0 })]
    await renderPanel()

    await user.click(screen.getByRole('button', { name: /^Credit$/i }))
    await user.type(screen.getByLabelText('Amount'), '180.01')
    await user.type(screen.getByLabelText('Reason'), 'Correction')
    await user.click(screen.getByRole('button', { name: /Issue credit note/i }))

    expect(screen.getByText(/Credit amount is too high/i)).toBeInTheDocument()
    expect(creditMutate).not.toHaveBeenCalled()
  })

  it('requires review for a taxed historical invoice with a prior unallocated credit', async () => {
    const user = userEvent.setup()
    invoices = [makeInvoice({ credited_minor: 6000 })]
    await renderPanel()
    await user.click(screen.getByRole('button', { name: /^Credit$/i }))
    expect(screen.queryByLabelText('Amount')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Credit entire remaining invoice/i })).toBeDisabled()
    expect(await screen.findByText(/Historical tax attribution unavailable/i)).toBeInTheDocument()
  })
  it('hides void and credit from somebody who cannot correct', async () => {
    invoices = [makeInvoice()]
    await renderPanel({ canCorrect: false })

    expect(screen.queryByRole('button', { name: /^Void$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Credit$/i })).not.toBeInTheDocument()
    // Reading and downloading stay available: seeing what was sent is not a
    // manager's privilege.
    expect(screen.getByRole('button', { name: /PDF/i })).toBeInTheDocument()
  })

  it('offers no correction on a credit note, which is already a correction', async () => {
    invoices = [
      makeInvoice({ kind: 'credit_note', document_number: 'CRN-00003', credits_invoice_id: 'x' }),
    ]
    await renderPanel({ canCorrect: true })

    expect(screen.queryByRole('button', { name: /^Credit$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Void$/i })).not.toBeInTheDocument()
  })
})

/**
 * When the rental has moved on and the document has not.
 *
 * This is WP6's missing half. An issued invoice is frozen on purpose and a
 * rental is not, so extending a hire or settling the distance at return
 * leaves the customer holding a figure that is no longer the agency's
 * position — and before this notice existed, nothing in the product said so.
 */
describe('the drift between a rental and its invoice', () => {
  it('says nothing while the two agree', async () => {
    invoices = [makeInvoice()]
    position = makePosition()
    await renderPanel()

    expect(screen.queryByText(/no longer|now charges/i)).not.toBeInTheDocument()
  })

  it('says nothing before an invoice exists', async () => {
    invoices = []
    position = makePosition({
      state: 'not_invoiced',
      live_invoice_id: null,
      live_invoice_number: null,
      invoiced_total_minor: 0,
      net_invoiced_minor: 0,
      difference_minor: 24000,
    })
    await renderPanel()

    expect(screen.getByText(/No invoice yet/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Replace this invoice/i })).not.toBeInTheDocument()
  })

  it('names the difference and what caused it', async () => {
    invoices = [makeInvoice()]
    position = makePosition({
      state: 'understated',
      rental_total_minor: 34000,
      difference_minor: 10000,
      charges_added_minor: 10000,
      amendments_since: 1,
      extensions_since: 1,
    })
    await renderPanel()

    expect(screen.getByText(/now charges more than its invoice says/i)).toBeInTheDocument()
    expect(screen.getByText(/current gross rental charges are/i)).toBeInTheDocument()
    expect(screen.getByText(/100\.00/)).toBeInTheDocument()
  })

  it('says it the other way round when a charge was taken back', async () => {
    invoices = [makeInvoice()]
    position = makePosition({
      state: 'overstated',
      rental_total_minor: 20000,
      difference_minor: -4000,
    })
    await renderPanel()

    expect(screen.getByText(/now charges less than its invoice says/i)).toBeInTheDocument()
    expect(screen.getByText(/current gross rental charges are/i)).toBeInTheDocument()
  })

  it('compares gross invoice charges with gross rental charges after a partial credit', async () => {
    invoices = [makeInvoice({ document_number: 'INV-00024' })]
    position = makePosition({
      live_invoice_number: 'INV-00024',
      invoiced_total_minor: 52_800,
      credited_minor: 12_000,
      net_invoiced_minor: 40_800,
      rental_total_minor: 57_600,
      difference_minor: 16_800,
      state: 'understated',
      amendments_since: 1,
    })
    await renderPanel()

    expect(
      screen.getByText(
        /INV-00024 had original gross charges of €528\.00; current gross rental charges are €576\.00\. Gross charges increased by €48\.00/i,
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        /The issued document stays unchanged. The replacement carries forward existing customer credit without issuing it again\./i,
      ),
    ).toBeInTheDocument()
  })

  it('does not present a standalone credit as a gross rental charge increase', async () => {
    invoices = [makeInvoice({ document_number: 'INV-00024' })]
    position = makePosition({
      live_invoice_number: 'INV-00024',
      invoiced_total_minor: 52_800,
      credited_minor: 12_000,
      net_invoiced_minor: 40_800,
      rental_total_minor: 52_800,
      difference_minor: 12_000,
      state: 'understated',
      amendments_since: 0,
      extensions_since: 0,
      charges_added_minor: 0,
      distance_reconciled: false,
    })
    await renderPanel()

    expect(
      screen.getByText(
        /INV-00024 had original gross charges of €528\.00; current gross rental charges are €528\.00\. Gross charges match/i,
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Existing credits of €120\.00 remain separately applied/),
    ).toBeInTheDocument()
    expect(screen.getByText(/A credit reduced the amount on this invoice/i)).toBeInTheDocument()
    expect(
      screen.getByText(
        /The rental charge history has not changed since this invoice\. This is a customer concession; keep it in place rather than replacing the invoice\./i,
      ),
    ).toBeInTheDocument()
  })

  it('keeps a carried credit separate when a replacement invoice gross matches current rental charges', async () => {
    invoices = [makeInvoice({ document_number: 'INV-00050', total_minor: 57_600 })]
    position = makePosition({
      live_invoice_number: 'INV-00050',
      invoiced_total_minor: 57_600,
      credited_minor: 1_330,
      net_invoiced_minor: 56_270,
      rental_total_minor: 57_600,
      difference_minor: 1_330,
      state: 'understated',
      amendments_since: 1,
      charges_added_minor: 4_800,
    })
    await renderPanel()

    expect(
      screen.getByText(
        /INV-00050 had original gross charges of €576\.00; current gross rental charges are €576\.00\. Gross charges match/i,
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Existing credits of €13\.30 remain separately applied/),
    ).toBeInTheDocument()
  })

  it('does not present replacement as the fix for a standalone invoice credit', async () => {
    invoices = [makeInvoice({ document_number: 'INV-00024' })]
    position = makePosition({
      live_invoice_number: 'INV-00024',
      invoiced_total_minor: 66_000,
      credited_minor: 1_200,
      net_invoiced_minor: 64_800,
      rental_total_minor: 66_000,
      difference_minor: 0,
      state: 'current',
    })
    replacementPreview = {}
    await renderPanel()

    expect(screen.queryByText(/A credit reduced the amount on this invoice/i)).toBeNull()
    expect(screen.queryByRole('button', { name: /Replace this invoice/i })).not.toBeInTheDocument()
  })

  it('offers the replacement only to somebody who may credit', async () => {
    invoices = [makeInvoice()]
    position = makePosition({
      state: 'understated',
      rental_total_minor: 34000,
      difference_minor: 10000,
    })
    await renderPanel({ canCorrect: false })

    // The difference is still stated: knowing is not a manager's privilege.
    expect(screen.getByText(/now charges more than its invoice says/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Replace this invoice/i })).not.toBeInTheDocument()
  })

  it('will not re-issue without a reason, and sends the one given', async () => {
    const user = userEvent.setup()
    invoices = [makeInvoice()]
    position = makePosition({ state: 'understated', difference_minor: 10000 })
    reissueMutate.mockReset()
    reissueMutate.mockResolvedValue(makeInvoice({ document_number: 'INV-00043' }))
    replacementPreview = {
      data: {
        quote_id: 'quote-1',
        invoice_number: 'INV-00042',
        invoice_total_minor: 24000,
        existing_credits_minor: 0,
        carried_customer_credit_minor: 0,
        revised_collectible_minor: 34000,
        customer_payments_minor: 0,
        outstanding_minor: 34000,
        available_customer_credit_minor: 0,
        currency: 'EUR',
      },
      isPending: false,
      isError: false,
      refetch: vi.fn(),
    }

    await renderPanel()
    await user.click(screen.getByRole('button', { name: /Replace this invoice/i }))

    expect(
      screen.getByText(
        /Review the current financial position. The replacement preserves existing customer credit/i,
      ),
    ).toBeInTheDocument()

    const confirm = screen.getByRole('button', { name: /Credit and re-issue/i })
    expect(confirm).toBeDisabled()
    expect(reissueMutate).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('Why'), 'Extended by two days')
    await user.click(screen.getByRole('button', { name: /Credit and re-issue/i }))

    expect(reissueMutate).toHaveBeenCalledTimes(1)
    const sent = reissueMutate.mock.calls[0]![0] as Record<string, unknown>
    expect(sent.rentalId).toBe('rental-1')
    expect(sent.reason).toBe('Extended by two days')
    expect(sent.quoteId).toBe('quote-1')
    expect(typeof sent.idempotencyKey).toBe('string')
  })
})
