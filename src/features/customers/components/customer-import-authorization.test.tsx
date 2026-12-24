import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  closeCustomerImportSession,
  createCustomer,
  createCustomerDocument,
  openCustomerImportSession,
  getSupabaseClient,
  useOrganization,
  useRole,
} = vi.hoisted(() => ({
  closeCustomerImportSession: vi.fn(),
  createCustomer: vi.fn(),
  createCustomerDocument: vi.fn(),
  openCustomerImportSession: vi.fn(),
  getSupabaseClient: vi.fn(),
  useOrganization: vi.fn(),
  useRole: vi.fn(),
}))

vi.mock('../api', () => ({
  closeCustomerImportSession,
  createCustomer,
  createCustomerDocument,
  openCustomerImportSession,
  fetchCustomers: vi.fn(),
}))
vi.mock('@/lib/supabase/client', () => ({ getSupabaseClient }))
vi.mock('@/features/workspace/workspace-context', () => ({ useOrganization, useRole }))

import { ToastProvider } from '@/components/ui'

import { CustomerImportDialog } from './CustomerImportDialog'

/**
 * W2-D. Importing a customer list writes records with no country-qualified
 * telephone identity -- the one exception to a rule the rest of the product
 * enforces everywhere -- and the database now refuses every such row unless
 * the caller holds an open, reasoned, time-boxed manager authorization.
 *
 * The screen has two jobs because of it. Say who can do this BEFORE a file is
 * chosen, rather than letting somebody map fifty columns and watch fifty rows
 * fail one at a time; and give the authorization back when the run ends,
 * including when it ends badly.
 */

const CSV = 'First name,Last name\nAmina,Benali\nYoussef,Idrissi\n'

function selectCsv() {
  const input = document.querySelector('input[type="file"]')
  if (!(input instanceof HTMLInputElement)) throw new Error('no file input')
  return input
}

function renderDialog() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <CustomerImportDialog open onOpenChange={() => undefined} />
      </ToastProvider>
    </QueryClientProvider>,
  )
}

async function reachMappingStep(user: ReturnType<typeof userEvent.setup>) {
  const file = new File([CSV], 'customers.csv', { type: 'text/csv' })
  await user.upload(selectCsv(), file)
  await screen.findByText(/match your columns/i)
}

describe('bulk customer import authorization', () => {
  beforeEach(() => {
    useOrganization.mockReturnValue({ id: 'org-1', name: 'Atlas Cars', locale: 'en-GB' })
    useRole.mockReturnValue('manager')
    openCustomerImportSession.mockReset().mockResolvedValue({ id: 'session-1' })
    closeCustomerImportSession.mockReset().mockResolvedValue(undefined)
    createCustomer.mockReset().mockResolvedValue({ id: 'customer-1' })
    createCustomerDocument.mockReset().mockResolvedValue(undefined)
    getSupabaseClient.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({ limit: () => Promise.resolve({ data: [], error: null }) }),
        }),
      }),
    })
  })

  it('tells a member of staff a manager is needed before a file is chosen', () => {
    useRole.mockReturnValue('staff')
    renderDialog()

    expect(screen.getByText(/a manager has to run a bulk import/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /select file/i })).toBeDisabled()
  })

  it('does not warn a manager, who can choose a file', () => {
    renderDialog()

    expect(screen.queryByText(/a manager has to run a bulk import/i)).toBeNull()
    expect(screen.getByRole('button', { name: /select file/i })).toBeEnabled()
  })

  it('asks for the reason rather than inventing one, and holds the import until it has it', async () => {
    const user = userEvent.setup()
    renderDialog()
    await reachMappingStep(user)

    const importButton = screen.getByRole('button', { name: /^import \d+ customers?$/i })
    expect(importButton).toBeDisabled()

    await user.type(
      screen.getByLabelText(/why this import is authorized/i),
      'Migrating the list from the old booking system',
    )
    expect(importButton).toBeEnabled()

    await user.click(importButton)

    await waitFor(() => expect(openCustomerImportSession).toHaveBeenCalledTimes(1))
    expect(openCustomerImportSession).toHaveBeenCalledWith(
      'org-1',
      'Migrating the list from the old booking system',
    )
    await waitFor(() => expect(closeCustomerImportSession).toHaveBeenCalledWith('session-1'))
  })

  it('attempts no row at all when the authorization cannot be opened', async () => {
    openCustomerImportSession.mockRejectedValue(
      new Error('Only a manager can authorize a customer import.'),
    )
    const user = userEvent.setup()
    renderDialog()
    await reachMappingStep(user)

    await user.type(screen.getByLabelText(/why this import is authorized/i), 'Migration')
    await user.click(screen.getByRole('button', { name: /^import \d+ customers?$/i }))

    // The refusal reaches the screen as the mapped sentence, not the
    // database's own: toAppError is what the dialog shows.
    await screen.findByText(/only a manager, administrator or owner can authorize/i)
    expect(createCustomer).not.toHaveBeenCalled()
    expect(closeCustomerImportSession).not.toHaveBeenCalled()
  })

  it('gives the authorization back even when rows failed', async () => {
    createCustomer.mockRejectedValue(new Error('That record already exists.'))
    const user = userEvent.setup()
    renderDialog()
    await reachMappingStep(user)

    await user.type(screen.getByLabelText(/why this import is authorized/i), 'Migration')
    await user.click(screen.getByRole('button', { name: /^import \d+ customers?$/i }))

    await waitFor(() => expect(closeCustomerImportSession).toHaveBeenCalledWith('session-1'))
    expect(await screen.findByText(/could not be/i)).toBeInTheDocument()
  })

  it('says so when the authorization could not be closed', async () => {
    closeCustomerImportSession.mockRejectedValue(new Error('Could not reach the server.'))
    const user = userEvent.setup()
    renderDialog()
    await reachMappingStep(user)

    await user.type(screen.getByLabelText(/why this import is authorized/i), 'Migration')
    await user.click(screen.getByRole('button', { name: /^import \d+ customers?$/i }))

    expect(await screen.findByText(/the import authorization is still open/i)).toBeInTheDocument()
  })
})
