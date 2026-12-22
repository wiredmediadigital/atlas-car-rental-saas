import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { approve, fetchPending, getSupabaseClient } = vi.hoisted(() => ({
  approve: vi.fn(),
  fetchPending: vi.fn(),
  getSupabaseClient: vi.fn(),
}))

vi.mock('../api', () => ({
  approveRestrictedCustomerCommitment: approve,
  fetchPendingRestrictedApprovalCustomerIds: fetchPending,
}))
vi.mock('@/lib/supabase/client', () => ({ getSupabaseClient }))

import { ToastProvider } from '@/components/ui'

import { RestrictedCommitmentReview } from './RestrictedCommitmentReview'

function renderReview(canApprove = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <RestrictedCommitmentReview
          rentalId="rental-1"
          candidates={[{ id: 'customer-1', name: 'Amina Benali' }]}
          canApprove={canApprove}
        />
      </ToastProvider>
    </QueryClientProvider>,
  )
}

describe('Restricted rental commitment review', () => {
  beforeEach(() => {
    approve.mockReset().mockResolvedValue(undefined)
    fetchPending.mockReset().mockResolvedValue([])
    getSupabaseClient.mockReturnValue({
      from: () => ({
        select: () => ({
          in: () =>
            Promise.resolve({
              data: [{ id: 'customer-1', eligibility_state: 'restricted' }],
              error: null,
            }),
        }),
      }),
    })
  })

  it('requires a recorded reason and binds approval to the current rental and person', async () => {
    const user = userEvent.setup()
    renderReview()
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
    renderReview(false)
    await screen.findByText(/manager approval required/i)
    expect(screen.queryByRole('button', { name: /review restricted customer/i })).toBeNull()
  })

  it('requires a fresh approval-status check before exposing the manager action', async () => {
    const user = userEvent.setup()
    fetchPending.mockRejectedValueOnce(new Error('network unavailable')).mockResolvedValue([])
    renderReview()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/could not check approval status/i)
    expect(screen.getByRole('button', { name: /review restricted customer/i })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /review restricted customer/i })).toBeEnabled(),
    )
  })
})
