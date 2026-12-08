import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import { CountryDirectoryPage } from './CountryDirectoryPage'

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({ status: 'unauthenticated' }),
}))

describe('M1 country directory preview', () => {
  it('lists all ten completed pages and advertises controlled publication state', () => {
    render(
      <MemoryRouter>
        <CountryDirectoryPage />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      /growing rental businesses/i,
    )
    expect(screen.getAllByText(/controlled local preview · draft · noindex/i)).toHaveLength(10)
    expect(screen.getAllByRole('link', { name: /united states/i })[0]).toHaveAttribute(
      'href',
      '/__preview/countries/united-states',
    )
    expect(screen.getAllByRole('link', { name: /canada/i })[0]).toHaveAttribute(
      'href',
      '/__preview/countries/canada',
    )
  })
})
