import { AppProviders } from './app/providers/AppProviders'
import { PublicMarketingProviders } from './app/providers/PublicMarketingProviders'
import { AppRouter } from './app/routes/AppRouter'
import { isPublicMarketingPath } from './app/public-marketing'
import { ErrorBoundary } from './components/feedback/ErrorBoundary'
import { getEnvironment } from './lib/config/env'
import { ConfigurationRequired } from './components/feedback/ConfigurationRequired'

export function App() {
  const environment = getEnvironment()

  // Checked before anything mounts. Starting the application against a missing
  // or privileged key would either fail obscurely on the first query or, worse,
  // succeed with a key that bypasses every tenant boundary.
  if (environment.status !== 'ok' && !isPublicMarketingPath(window.location.pathname)) {
    return <ConfigurationRequired problems={environment.problems} />
  }

  const providers =
    environment.status === 'ok' ? (
      <AppProviders>
        <AppRouter />
      </AppProviders>
    ) : (
      <PublicMarketingProviders>
        <AppRouter configurationProblems={environment.problems} />
      </PublicMarketingProviders>
    )

  return <ErrorBoundary>{providers}</ErrorBoundary>
}
