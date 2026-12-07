const PUBLIC_MARKETING_PATTERNS = [
  /^\/$/,
  /^\/car-rental-software\/[^/]+(?:\/|$)/,
  /^\/[^/]+\/car-rental-software\/[^/]+(?:\/|$)/,
  /^\/vehicle-rental-software\/[^/]+(?:\/|$)/,
  /^\/[^/]+\/vehicle-rental-software\/[^/]+(?:\/|$)/,
  /^\/(?:help|privacy|terms|data-processing)(?:\/|$)/,
  /^\/book\/[^/]+(?:\/|$)/,
] as const

const DEVELOPMENT_PREVIEW_PATTERNS = import.meta.env.DEV
  ? [
      /^\/countries(?:\/|$)/,
      /^\/solutions(?:\/|$)/,
      /^\/__preview\/(?:countries|solutions)(?:\/|$)/,
    ]
  : []

export function isPublicMarketingPath(pathname: string): boolean {
  return [...PUBLIC_MARKETING_PATTERNS, ...DEVELOPMENT_PREVIEW_PATTERNS].some((pattern) =>
    pattern.test(pathname),
  )
}
