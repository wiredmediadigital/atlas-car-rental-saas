import { BrowserRouter } from 'react-router-dom'

import { AppProviders } from './app/providers/AppProviders'
import { PublicMarketingProviders } from './app/providers/PublicMarketingProviders'
import { AppRouter } from './app/routes/AppRouter'
import { isPublicMarketingPath } from './app/public-marketing'
import { ConfigurationRequired } from './components/feedback/ConfigurationRequired'
import { ErrorBoundary } from './components/feedback/ErrorBoundary'
import { getEnvironment } from './lib/config/env'
import { MarketingHomePage } from './pages/marketing/MarketingHomePage'

export function App() {
  const environment = getEnvironment()

  // Checked before anything mounts. Starting the application against a missing
  // or privileged key would either fail obscurely on the first query or, worse,
  // succeed with a key that bypasses every tenant boundary.
  if (environment.status !== 'ok' && !isPublicMarketingPath(window.location.pathname)) {
    return <ConfigurationRequired problems={environment.problems} />
  }

  // The homepage is the only public route that must remain immediately
  // renderable while the application is unconfigured. Keeping this small
  // branch outside the lazy application router prevents a configuration error
  // or a slow route chunk from turning the public marketing surface into a
  // database loading screen.
  if (environment.status !== 'ok' && window.location.pathname === '/') {
    return (
      <ErrorBoundary>
        <PublicMarketingProviders>
          <BrowserRouter>
            <MarketingHomePage
              solutionDirectoryHref={import.meta.env.DEV ? '/solutions' : undefined}
            />
          </BrowserRouter>
        </PublicMarketingProviders>
      </ErrorBoundary>
    )
  }

  const providers =
    environment.status === 'ok' ? (
      <AppProviders>
        <AppRouter />
      </AppProviders>
    ) : (
      <PublicMarketingProviders>
        <AppRouter />
      </PublicMarketingProviders>
    )

  return <ErrorBoundary>{providers}</ErrorBoundary>
}
