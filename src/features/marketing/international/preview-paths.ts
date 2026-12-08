export const marketingPreviewDirectoryPath = '/countries'
export const marketingPreviewCountryRoute = '/__preview/countries/:countrySlug'

export function marketingPreviewCountryPath(slug: string): string {
  return `/__preview/countries/${slug}`
}
