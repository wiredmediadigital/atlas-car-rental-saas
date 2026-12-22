import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { AuthContext, type AuthContextValue } from '@/features/auth/auth-context'
import { SecondFactorContext } from '@/features/auth/second-factor-context'
import {
  WorkspaceContext,
  type WorkspaceContextValue,
} from '@/features/workspace/workspace-context'
import type { OrgRole } from '@/types/database'
import { AppRouter } from './AppRouter'
import { warmHelpRoutes } from '@/features/help/help-test-support'

vi.mock('@/pages/auth/SignInPage', () => ({
  SignInPage: () => <p>Sign-in route rendered</p>,
}))
vi.mock('@/features/workspace/WorkspaceProvider', () => ({
  WorkspaceProvider: ({ children }: { children: ReactNode }) => children,
}))
vi.mock('@/components/layout/AppShell', async () => {
  const { Outlet } = await import('react-router-dom')
  return { AppShell: () => <Outlet /> }
})

beforeAll(warmHelpRoutes)

function visit(path: string) {
  window.history.pushState({}, '', path)
  return render(<AppRouter />)
}

function authenticatedValue(): AuthContextValue {
  const session = { user: { id: 'route-test-user' } } as AuthContextValue['session']
  return {
    status: 'authenticated',
    session,
    user: session?.user ?? null,
    isRecoverySession: false,
    signOut: () => Promise.resolve(),
  }
}

function workspaceValue(role: OrgRole): WorkspaceContextValue {
  return {
    status: 'ready',
    memberships: [],
    organization: null,
    membership: null,
    role,
    billingAccessState: null,
    error: null,
    switchOrganization: () => undefined,
    refresh: () => Promise.resolve(),
  }
}

afterEach(() => {
  window.history.pushState({}, '', '/')
})

describe('application browser routing', () => {
  it('loads a direct deep link with its route parameter', async () => {
    visit('/help/rentals')

    expect(await screen.findByRole('heading', { level: 1, name: 'Rentals' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/help/rentals')
  })

  it('keeps malformed and unknown public help paths inside the help not-found view', async () => {
    visit('/help/%E0%A4%A')

    expect(
      await screen.findByRole('heading', { level: 1, name: /page does not exist/i }),
    ).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Help pages' })).toBeInTheDocument()
  })

  it('redirects a direct protected-route visit to sign-in for a signed-out session', async () => {
    window.history.pushState({}, '', '/rentals')
    render(
      <AuthContext.Provider
        value={{
          status: 'unauthenticated',
          session: null,
          user: null,
          isRecoverySession: false,
          signOut: () => Promise.resolve(),
        }}
      >
        <AppRouter />
      </AuthContext.Provider>,
    )

    expect(await screen.findByText('Sign-in route rendered')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/sign-in')
    expect(screen.queryByText(/rental list/i)).not.toBeInTheDocument()
  })

  it('refuses a direct owner-only route to a signed-in staff member', async () => {
    window.history.pushState({}, '', '/billing')
    render(
      <AuthContext.Provider value={authenticatedValue()}>
        <SecondFactorContext.Provider
          value={{
            state: { status: 'verified', factorId: 'route-test-factor' },
            level: 'aal2',
            isLoading: false,
            refresh: () => undefined,
          }}
        >
          <WorkspaceContext.Provider value={workspaceValue('staff')}>
            <AppRouter />
          </WorkspaceContext.Provider>
        </SecondFactorContext.Provider>
      </AuthContext.Provider>,
    )

    expect(await screen.findByText('You do not have access to this section')).toBeInTheDocument()
    expect(screen.queryByText(/billing settings/i)).not.toBeInTheDocument()
    expect(window.location.pathname).toBe('/billing')
  })

  it('follows popstate changes between a deep route and its parent route', async () => {
    visit('/help/rentals')
    expect(await screen.findByRole('heading', { level: 1, name: 'Rentals' })).toBeInTheDocument()

    window.history.pushState({}, '', '/help')
    fireEvent.popState(window)
    expect(
      await screen.findByRole('heading', { level: 1, name: /help centre/i }),
    ).toBeInTheDocument()

    window.history.pushState({}, '', '/help/rentals')
    fireEvent.popState(window)
    expect(await screen.findByRole('heading', { level: 1, name: 'Rentals' })).toBeInTheDocument()
  })
})
