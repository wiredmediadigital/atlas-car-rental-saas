import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ComplianceOptions } from '@/lib/compliance/expiry'
import type { CustomerDocument } from '@/types/database'

import { CustomerDocumentsPanel } from './components/CustomerDocumentsPanel'

const useCustomerDocuments = vi.hoisted(() => vi.fn())
const useCreateCustomerDocument = vi.hoisted(() => vi.fn())
const useUploadDocumentFile = vi.hoisted(() => vi.fn())
const useDeleteCustomerDocument = vi.hoisted(() => vi.fn())

vi.mock('./queries', () => ({
  useCustomerDocuments,
  useCreateCustomerDocument,
  useUploadDocumentFile,
  useDeleteCustomerDocument,
}))

/*
 * The number is no longer in the row. It is fetched by a call that checks
 * membership server-side and records who asked, so the browser test stubs
 * that call rather than the data.
 */
const revealCustomerDocumentNumber = vi.hoisted(() => vi.fn())
vi.mock('./api', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, revealCustomerDocumentNumber }
})
vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => ({ success: vi.fn(), error: vi.fn() }) }
})

const COMPLIANCE: ComplianceOptions = {
  timeZone: 'Europe/Lisbon',
  leadDays: 30,
  now: new Date('2026-06-15T12:00:00Z'),
}

const PASSPORT_NUMBER = 'X1234567'

const document = (over: Partial<CustomerDocument> = {}): CustomerDocument =>
  ({
    id: 'doc-1',
    organization_id: 'org-1',
    customer_id: 'cus-1',
    document_type: 'passport',
    document_number_masked: '•••• 4567',
    issuing_country: 'IE',
    issued_on: '2020-01-01',
    expires_on: '2030-01-01',
    license_classes: null,
    notes: null,
    file_path: null,
    file_name: null,
    uploaded_at: null,
    ...over,
  }) as CustomerDocument

function renderPanel({
  documents = [document()],
  canEdit = true,
  canDelete = true,
  openAction = null as string | null,
  onActionHandled = vi.fn(),
} = {}) {
  useCustomerDocuments.mockReturnValue({ data: documents, isPending: false })
  useCreateCustomerDocument.mockReturnValue({ mutate: vi.fn(), isPending: false })
  useUploadDocumentFile.mockReturnValue({ mutate: vi.fn(), isPending: false })
  useDeleteCustomerDocument.mockReturnValue({ mutate: vi.fn(), isPending: false })

  render(
    <CustomerDocumentsPanel
      organizationId="org-1"
      customerId="cus-1"
      compliance={COMPLIANCE}
      locale="en-IE"
      canEdit={canEdit}
      canDelete={canDelete}
      openAction={openAction}
      onActionHandled={onActionHandled}
    />,
  )
  return { onActionHandled }
}

beforeEach(() => {
  vi.clearAllMocks()
  revealCustomerDocumentNumber.mockResolvedValue(PASSPORT_NUMBER)
})

/*
 * RD-1, section 5.6. The server-side half of this audit is in
 * supabase/tests/customers.test.ts, which proves that one agency cannot read
 * another's scans even knowing the exact storage key, that a path-traversal
 * key is refused, and that deleting a scan is reserved for a manager. What
 * follows is the half that lives in the browser.
 */
describe('a document number is evidence, not a display field', () => {
  it('masks the number until somebody asks for it', () => {
    renderPanel()

    expect(screen.queryByText(PASSPORT_NUMBER)).not.toBeInTheDocument()
    // Enough of the tail to match the document in somebody's hand, no more --
    // and computed by the database, not by trimming a value the page already
    // had.
    expect(screen.getByText('•••• 4567')).toBeInTheDocument()
    expect(revealCustomerDocumentNumber).not.toHaveBeenCalled()
  })

  it('shows the whole number on a deliberate action, and only then asks for it', async () => {
    renderPanel()

    expect(revealCustomerDocumentNumber).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: /show the full passport number/i }))

    expect(await screen.findByText(PASSPORT_NUMBER)).toBeInTheDocument()
    expect(revealCustomerDocumentNumber).toHaveBeenCalledWith('doc-1')
  })

  it('keeps the expiry and qualification information visible either way', () => {
    renderPanel({
      documents: [
        document({
          document_type: 'driver_license',
          license_classes: ['B', 'C1'],
          expires_on: '2026-07-01',
        }),
      ],
    })

    expect(screen.getByText(/classes b, c1/i)).toBeInTheDocument()
    expect(screen.getByText(/jul 1, 2026|01 jul 2026|1 jul 2026/i)).toBeInTheDocument()
  })
})

describe('what a reader without permission is offered', () => {
  it('offers no way to add or replace a document', () => {
    renderPanel({ canEdit: false, canDelete: false })

    expect(screen.queryByRole('button', { name: /add document/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /attach scan/i })).not.toBeInTheDocument()
  })

  it('offers no way to delete one', () => {
    renderPanel({ canEdit: true, canDelete: false })

    expect(screen.queryByRole('button', { name: /delete this passport/i })).not.toBeInTheDocument()
  })

  it('still shows what is on file', () => {
    renderPanel({ canEdit: false, canDelete: false })

    // The record is readable; only the controls that change it are absent.
    expect(screen.getByText('•••• 4567')).toBeInTheDocument()
    expect(screen.getByText(/identity documents/i)).toBeInTheDocument()
  })
})

/*
 * RD-1, section 5.8. A quick action is an intent; this panel decides whether
 * to honour it, under the same test that renders its own button. If that
 * were not so, a URL would be a way around a permission.
 */
describe('a quick action cannot open a dialog the panel would refuse to offer', () => {
  it('opens the identification dialog for somebody who may record one', () => {
    renderPanel({ openAction: 'add-document', canEdit: true })

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText(/record identification/i)).toBeInTheDocument()
  })

  it('opens nothing at all for somebody who may not', () => {
    renderPanel({ openAction: 'add-document', canEdit: false })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('ignores an intent that belongs to another tab', () => {
    renderPanel({ openAction: 'record-on-account', canEdit: true })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('tells the page the intent is spent once the dialog is closed', async () => {
    const { onActionHandled } = renderPanel({ openAction: 'add-document', canEdit: true })

    await userEvent.click(screen.getByRole('button', { name: /cancel/i }))

    expect(onActionHandled).toHaveBeenCalled()
  })
})
