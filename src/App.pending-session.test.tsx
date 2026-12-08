import { render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { App } from './App'
import { resetEnvironmentCache } from './lib/config/env'
import type * as SupabaseClientModule from './lib/supabase/client'

const getSession = vi.hoisted(() => vi.fn(() => new Promise(() => {})))

vi.mock('./lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof SupabaseClientModule>()),
  getSupabaseClient: () => ({
    auth: {
      getSession,
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
    functions: { invoke: () => Promise.resolve({ data: null, error: null }) },
  }),
}))

afterEach(() => {
  vi.unstubAllEnvs()
  resetEnvironmentCache()
})

it('shows the public homepage while configured session restoration is pending', async () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_example')
  resetEnvironmentCache()
  window.history.replaceState({}, '', '/')
  render(<App />)

  expect(getSession).toHaveBeenCalled()
  expect(
    await screen.findByRole('heading', { name: /run your entire vehicle rental business/i }),
  ).toBeVisible()
  expect(screen.queryByText(/restoring your session/i)).not.toBeInTheDocument()
})
