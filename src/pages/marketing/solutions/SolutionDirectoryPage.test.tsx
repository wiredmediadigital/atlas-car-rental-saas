import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import { AuthContext, type AuthContextValue } from '@/features/auth/auth-context'

import { SolutionDirectoryPage } from './SolutionDirectoryPage'

const authValue: AuthContextValue = {
  status: 'unauthenticated',
  session: null,
  user: null,
  isRecoverySession: false,
  signOut: () => Promise.resolve(),
}

describe('SolutionDirectoryPage', () => {
  it('lists every implemented solution as a controlled local preview', () => {
    render(
      <MemoryRouter initialEntries={['/solutions']}>
        <AuthContext.Provider value={authValue}>
          <SolutionDirectoryPage />
        </AuthContext.Provider>
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/vehicle rental solutions/i)
    expect(
      screen
        .getAllByRole('link', { name: /truck rental software/i })
        .some((link) => link.getAttribute('href') === '/__preview/solutions/truck-rental-software'),
    ).toBe(true)
    expect(screen.getAllByText(/controlled local preview/i)).toHaveLength(12)
    expect(screen.getByText(/leasing pages remain future opportunities/i)).toBeInTheDocument()
  })
})
