import {
  marketingPreviewSolutionPath,
  marketingPreviewSolutionsPath,
} from '@/features/marketing/solutions/preview-paths'
import { solutionRegistry } from '@/features/marketing/solutions/registry'

import { MarketingHomePage } from './MarketingHomePage'

const solutionLinks = solutionRegistry.map((solution) => ({
  label: solution.solutionName,
  href: marketingPreviewSolutionPath(solution.slug),
}))

export function MarketingHomePreviewPage() {
  return (
    <MarketingHomePage
      solutionLinks={solutionLinks}
      solutionDirectoryHref={marketingPreviewSolutionsPath}
    />
  )
}
