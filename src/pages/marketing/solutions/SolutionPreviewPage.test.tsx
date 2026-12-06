import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext, type AuthContextValue } from '@/features/auth/auth-context'
import { usePublicPricing } from '@/features/marketing/queries'

import { SolutionPreviewPage } from './SolutionPreviewPage'

vi.mock('@/features/marketing/queries', () => ({ usePublicPricing: vi.fn() }))

const authValue: AuthContextValue = {
  status: 'unauthenticated',
  session: null,
  user: null,
  isRecoverySession: false,
  signOut: () => Promise.resolve(),
}

beforeEach(() => {
  vi.mocked(usePublicPricing).mockReturnValue({ data: undefined } as ReturnType<
    typeof usePublicPricing
  >)
})

describe('SolutionPreviewPage', () => {
  it('renders a substantive truck solution with related links and noindex metadata', () => {
    const { unmount } = render(
      <AuthContext.Provider value={authValue}>
        <MemoryRouter initialEntries={['/__preview/solutions/truck-rental-software']}>
          <Routes>
            <Route path="/__preview/solutions/:solutionSlug" element={<SolutionPreviewPage />} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    )

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/truck rental software/i)
    expect(screen.getByRole('heading', { name: /rental business challenges/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /supported workflows/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /frequently asked questions/i })).toBeInTheDocument()
    const ctas = screen.getAllByRole('link', { name: /start your agency/i })
    expect(ctas.length).toBeGreaterThan(0)
    for (const cta of ctas) expect(cta).toHaveAttribute('href', '/sign-up')
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute(
      'content',
      'noindex, nofollow, noarchive',
    )

    unmount()
    expect(document.querySelector('meta[name="robots"]')).toBeNull()
    expect(document.querySelector('meta[http-equiv="X-Robots-Tag"]')).toBeNull()
    expect(document.querySelector('meta[property="og:title"]')).toBeNull()
  })

  it('does not render a customer-facing leasing page', () => {
    render(
      <AuthContext.Provider value={authValue}>
        <MemoryRouter initialEntries={['/__preview/solutions/truck-leasing-software']}>
          <Routes>
            <Route path="/__preview/solutions/:solutionSlug" element={<SolutionPreviewPage />} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    )

    expect(screen.getByText(/that page does not exist/i)).toBeInTheDocument()
  })
})
