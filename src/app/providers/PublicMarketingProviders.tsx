import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ReactNode, useState } from 'react'

import { AuthContext, type AuthContextValue } from '@/features/auth/auth-context'

const PUBLIC_AUTH: AuthContextValue = {
  status: 'unauthenticated',
  session: null,
  user: null,
  isRecoverySession: false,
  signOut: () => Promise.resolve(),
}

export function PublicMarketingProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: false, staleTime: 5 * 60_000 },
        },
      }),
  )

  return (
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={PUBLIC_AUTH}>{children}</AuthContext.Provider>
    </QueryClientProvider>
  )
}
