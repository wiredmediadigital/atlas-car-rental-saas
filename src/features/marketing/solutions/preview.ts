import { getSolution, type SolutionMarketingConfig } from './registry'

export type SolutionPreviewRoute =
  { kind: 'preview'; solution: SolutionMarketingConfig } | { kind: 'not-found' }

export function resolveSolutionPreviewRoute(slug: string): SolutionPreviewRoute {
  const solution = getSolution(slug)
  return solution ? { kind: 'preview', solution } : { kind: 'not-found' }
}
