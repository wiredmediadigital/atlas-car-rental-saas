import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { priorityCountrySlugs } from '@/features/marketing/international/priority-country-content'

import { CountryPreviewPage } from './CountryPreviewPage'

vi.mock('@/features/marketing/queries', () => ({
  usePublicPricing: () => ({ data: undefined }),
}))

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({ status: 'unauthenticated' }),
}))

function renderPreview(slug: string) {
  return render(
    <MemoryRouter initialEntries={[`/__preview/countries/${slug}`]}>
      <Routes>
        <Route path="/__preview/countries/:countrySlug" element={<CountryPreviewPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('M1 country landing pages', () => {
  beforeEach(() => {
    document.head.innerHTML = '<title>Previous page</title>'
  })

  it.each(priorityCountrySlugs)('renders a substantive %s preview page', async (slug) => {
    renderPreview(slug)

    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: /rental and contract management/i }),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /fleet and scheduling/i })).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: /financial and operational management/i }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: /all-inclusive product modules/i }),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /why choose pevvy/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /target markets/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /frequently asked questions/i })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /start your agency/i })[0]).toHaveAttribute(
      'href',
      '/sign-up',
    )
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute(
      'content',
      'noindex, nofollow, noarchive',
    )
  })

  it('does not render a preview for an undeveloped country', async () => {
    renderPreview('nigeria')

    expect(await screen.findByText(/that page does not exist/i)).toBeInTheDocument()
  })
})
