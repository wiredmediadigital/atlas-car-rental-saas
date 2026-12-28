import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ReactNode, useState } from 'react'

import { ToastProvider } from '@/components/ui'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { RecordPendingTermsAcceptance } from '@/features/auth/components/RecordPendingTermsAcceptance'
import { SecondFactorProvider } from '@/features/auth/SecondFactorProvider'
import { reportOperationalFailure, surfaceFromQueryKey } from '@/lib/observability/report-failure'
import { toAppError } from '@/lib/supabase/errors'

function createQueryClient(): QueryClient {
  return new QueryClient({
    /*
     * P-9. A read that fails for a reason nobody chose is counted against the
     * agency, so somebody can find out later that it happened. The surface is
     * taken from the query key -- which starts ['organization', <id>, <area>,
     * …] in this product, so the id is there and the area is the next two
     * parts -- and everything after it is an identifier that is deliberately
     * dropped.
     *
     * READS ONLY, and that is a real limit rather than an oversight. A
     * mutation carries no key, so there is nothing to derive a surface from
     * without annotating every call site; a failing save is reported to the
     * person immediately, which a failing background read is not, and that is
     * why the read is the one worth counting. The register records the gap.
     */
    queryCache: new QueryCache({
      onError: (error, query) => {
        const key = query.queryKey
        if (key[0] !== 'organization' || typeof key[1] !== 'string') return
        void reportOperationalFailure({
          organizationId: key[1],
          surface: surfaceFromQueryKey(key),
          error,
        })
      },
    }),
    defaultOptions: {
      queries: {
        // Agency data changes when a colleague changes it, not on a timer.
        // Refetching on focus keeps a staff member's screen current when they
        // come back to the tab, without polling all day.
        refetchOnWindowFocus: true,
        staleTime: 30_000,
        retry: (failureCount, error) => {
          const kind = toAppError(error).kind
          // Retrying a permission or validation failure just repeats it.
          if (kind === 'permission' || kind === 'validation' || kind === 'notFound') return false
          return failureCount < 2
        },
      },
      mutations: {
        retry: false,
      },
    },
  })
}

export function AppProviders({ children }: { children: ReactNode }) {
  // Created once per mount: a client shared across React roots would leak one
  // tenant's cached reads into another's session after a sign-out.
  const [queryClient] = useState(createQueryClient)

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          {/*
           * Renders nothing. It finishes recording an agreement whose write was
           * lost between the invitation screen and the server. Above the
           * second-factor gate on purpose: a person who agreed and then got
           * stuck on enrolment still has their acceptance completed, and the
           * read it makes is of their own profile row, which an aal1 session
           * can always see.
           */}
          <RecordPendingTermsAcceptance />
          {/*
           * Above the router, because the guard and the second-factor screens
           * are different branches of it and must share one answer: the screens
           * are the only things that can tell the guard they have changed it.
           */}
          <SecondFactorProvider>{children}</SecondFactorProvider>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  )
}
