import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { approve, fetchApprovals, getSupabaseClient } = vi.hoisted(() => ({
  approve: vi.fn(),
  fetchApprovals: vi.fn(),
  getSupabaseClient: vi.fn(),
}))

vi.mock('../api', () => ({
  approveRestrictedCustomerCommitment: approve,
  fetchRestrictedCommitmentApprovals: fetchApprovals,
}))
vi.mock('@/lib/supabase/client', () => ({ getSupabaseClient }))

import { ToastProvider } from '@/components/ui'
import type { RentalStatus } from '@/types/database'

import { RentalEligibilityPanel } from './RentalEligibilityPanel'

function eligibility(state: string) {
  getSupabaseClient.mockReturnValue({
    from: () => ({
      select: () => ({
        in: () =>
          Promise.resolve({ data: [{ id: 'customer-1', eligibility_state: state }], error: null }),
      }),
    }),
  })
}

function renderPanel({
  canApprove = true,
  rentalStatus = 'draft',
}: { canApprove?: boolean; rentalStatus?: RentalStatus } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <RentalEligibilityPanel
          rentalId="rental-1"
          rentalStatus={rentalStatus}
          candidates={[{ id: 'customer-1', name: 'Amina Benali' }]}
          canApprove={canApprove}
          actorNames={new Map([['user-9', 'Salma Idrissi']])}
          locale="en-IE"
          timeZone="Europe/Dublin"
        />
      </ToastProvider>
    </QueryClientProvider>,
  )
}

const PENDING_APPROVAL = {
  id: 'approval-1',
  customerId: 'customer-1',
  reason: 'Reviewed identity and documents',
  actorId: 'user-9',
  createdAt: '2027-01-05T10:00:00Z',
  consumedAt: null,
}

describe('Restricted rental commitment review', () => {
  beforeEach(() => {
    approve.mockReset().mockResolvedValue(undefined)
    fetchApprovals.mockReset().mockResolvedValue([])
    eligibility('restricted')
  })

  it('requires a recorded reason and binds approval to the current rental and person', async () => {
    const user = userEvent.setup()
    renderPanel()
    await screen.findByText(/manager approval required/i)
    await user.click(screen.getByRole('button', { name: /review restricted customer/i }))
    const submit = screen.getByRole('button', { name: /record approval/i })
    expect(submit).toBeDisabled()
    await user.type(screen.getByRole('textbox'), 'Reviewed identity and documents')
    await user.click(submit)
    await waitFor(() =>
      expect(approve).toHaveBeenCalledWith({
        rentalId: 'rental-1',
        customerId: 'customer-1',
        reason: 'Reviewed identity and documents',
      }),
    )
  })

  it('does not offer an approval action to staff', async () => {
    renderPanel({ canApprove: false })
    await screen.findByText(/manager approval required/i)
    expect(screen.queryByRole('button', { name: /review restricted customer/i })).toBeNull()
  })

  it('tells staff a manager must review, without claiming no approval exists', async () => {
    renderPanel({ canApprove: false })
    await screen.findByText(/manager approval required/i)
    expect(screen.getByText(/a manager has to review this reservation/i)).toBeInTheDocument()
    expect(screen.queryByText(/record an approval for this rental/i)).toBeNull()
  })

  it('requires a fresh approval-status check before exposing the manager action', async () => {
    const user = userEvent.setup()
    fetchApprovals.mockRejectedValueOnce(new Error('network unavailable')).mockResolvedValue([])
    renderPanel()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/could not check approval status/i)
    expect(screen.getByRole('button', { name: /review restricted customer/i })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /review restricted customer/i })).toBeEnabled(),
    )
  })

  /*
   * W2-F07. The panel used to assert both of these at once, because the
   * "required" alert was gated on the customer being Restricted and nothing
   * else. A manager who had just recorded an approval was told it was still
   * needed, immediately above a note saying it was already there.
   */
  it('stops asking for an approval once one is recorded', async () => {
    fetchApprovals.mockResolvedValue([PENDING_APPROVAL])
    renderPanel()
    await screen.findByText(/approval recorded/i)
    expect(screen.queryByText(/manager approval required/i)).toBeNull()
    expect(screen.queryByRole('button', { name: /review restricted customer/i })).toBeNull()
  })

  it('never says "consume" to the desk', async () => {
    fetchApprovals.mockResolvedValue([PENDING_APPROVAL])
    const { container } = renderPanel()
    await screen.findByText(/approval recorded/i)
    expect(container.textContent).not.toMatch(/consume/i)
  })

  it('keeps the approval, the approver and the reason after confirmation', async () => {
    fetchApprovals.mockResolvedValue([{ ...PENDING_APPROVAL, consumedAt: '2027-01-05T11:00:00Z' }])
    renderPanel({ rentalStatus: 'reserved' })
    await screen.findByText(/approved commitment/i)
    expect(screen.getByText(/reviewed identity and documents/i)).toBeInTheDocument()
    expect(screen.getByText(/salma idrissi/i)).toBeInTheDocument()
    expect(screen.getByText(/cannot be reused for another booking/i)).toBeInTheDocument()
  })
})

/*
 * W2-F07, one step further along than the report found it. A commitment
 * approved under a Restricted status is part of this rental's record. Deriving
 * the summary from who is Restricted *now* made it vanish the moment the
 * customer was reinstated — which is the same fault the report describes at
 * confirmation.
 */
describe('a commitment approved before the customer was reinstated', () => {
  beforeEach(() => {
    approve.mockReset()
    fetchApprovals
      .mockReset()
      .mockResolvedValue([{ ...PENDING_APPROVAL, consumedAt: '2027-01-05T11:00:00Z' }])
    eligibility('can_rent')
  })

  it('keeps the approval on the rental after the restriction is lifted', async () => {
    renderPanel({ rentalStatus: 'reserved' })
    await screen.findByText(/approved commitment/i)
    expect(screen.getByText(/reviewed identity and documents/i)).toBeInTheDocument()
  })

  it('says nothing else, because there is nothing else to say', async () => {
    renderPanel({ rentalStatus: 'reserved' })
    await screen.findByText(/approved commitment/i)
    expect(screen.queryByText(/manager approval required/i)).toBeNull()
    expect(screen.queryByText(/is Restricted/i)).toBeNull()
  })

  it('does not show it to a member of staff, who cannot read the record', async () => {
    const { container } = renderPanel({ rentalStatus: 'reserved', canApprove: false })
    await waitFor(() => expect(container.textContent).not.toMatch(/checking customer eligibility/i))
    expect(container.textContent).toBe('')
  })
})

describe('Do not rent, across the life of a rental', () => {
  beforeEach(() => {
    approve.mockReset()
    fetchApprovals.mockReset().mockResolvedValue([])
    eligibility('do_not_rent')
  })

  it('refuses a new commitment on a draft and names the only way back', async () => {
    renderPanel()
    await screen.findByText(/this rental cannot be confirmed/i)
    expect(screen.getByText(/must reinstate the customer/i)).toBeInTheDocument()
    expect(screen.getByText(/no one-off override/i)).toBeInTheDocument()
  })

  /*
   * W2-F08. An existing confirmed reservation remains valid. The notice is
   * proportionate: it does not imply the booking is in doubt, and it does not
   * offer an action that would be refused.
   */
  it('leaves a confirmed reservation standing, and says so', async () => {
    renderPanel({ rentalStatus: 'active' })
    await screen.findByText(/this customer is marked do not rent/i)
    expect(screen.getByText(/may continue under its agreed terms/i)).toBeInTheDocument()
    expect(screen.queryByText(/cannot be confirmed/i)).toBeNull()
  })
})

describe('Flagged customers', () => {
  beforeEach(() => {
    approve.mockReset()
    fetchApprovals.mockReset().mockResolvedValue([])
    eligibility('flagged')
  })

  /*
   * W2-F05. A Flagged customer could be booked with no advisory anywhere. The
   * advisory is non-blocking by design: Flagged does not require approval and
   * must not acquire one here.
   */
  it('advises without blocking, and asks for no approval', async () => {
    renderPanel()
    await screen.findByText(/flagged customer/i)
    expect(screen.getByText(/does not block the booking/i)).toBeInTheDocument()
    expect(screen.queryByText(/manager approval required/i)).toBeNull()
    expect(screen.queryByRole('button', { name: /review restricted customer/i })).toBeNull()
  })
})

describe('A customer with nothing recorded against them', () => {
  it('shows no panel at all', async () => {
    approve.mockReset()
    fetchApprovals.mockReset().mockResolvedValue([])
    eligibility('can_rent')
    const { container } = renderPanel()
    await waitFor(() => expect(container.textContent).not.toMatch(/checking customer eligibility/i))
    expect(container.textContent).toBe('')
  })
})
