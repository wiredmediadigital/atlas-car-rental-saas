export const marketingPreviewSolutionsPath = '/__preview/solutions'
export const marketingPreviewSolutionRoute = '/__preview/solutions/:solutionSlug'

export function marketingPreviewSolutionPath(slug: string): string {
  return `${marketingPreviewSolutionsPath}/${slug}`
}
