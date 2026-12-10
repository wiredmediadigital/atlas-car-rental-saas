import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

export const STAGING_PROJECT = 'yeklucfthspvejlkffln'
export const PRODUCTION_PROJECT = 'ysnumxtzcgzyabrghxwq'
export const STAGING_URL = `https://${STAGING_PROJECT}.supabase.co`
export const STAGING_BUILD_INTENT = 'approved-local-build'
export const STAGING_ROBOTS = 'User-agent: *\nAllow: /\n'

function privilegedJwt(value) {
  const segments = value.split('.')
  if (segments.length !== 3) return false
  try {
    const payload = JSON.parse(Buffer.from(segments[1], 'base64url').toString('utf8'))
    return payload?.role === 'service_role'
  } catch {
    return false
  }
}

/** Validate only the effective process environment. Staging Vite mode reads no .env files. */
export function validateStagingEnvironment(env) {
  const errors = []
  if (env.PEVVY_STAGING_BUILD_INTENT !== STAGING_BUILD_INTENT)
    errors.push('explicit-intent-required')

  const url = env.VITE_SUPABASE_URL ?? ''
  try {
    const parsed = new URL(url)
    if (parsed.href !== `${STAGING_URL}/`) errors.push('approved-staging-url-required')
  } catch {
    errors.push('approved-staging-url-required')
  }

  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY ?? ''
  if (!key.startsWith('sb_publishable_') || key.length <= 'sb_publishable_'.length) {
    errors.push('browser-publishable-key-required')
  }
  if (env.VITE_SUPABASE_ANON_KEY) errors.push('legacy-key-conflict')

  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith('VITE_') || !value) continue
    if (value.includes(PRODUCTION_PROJECT)) errors.push('production-reference-in-browser-config')
    if (value.includes('sb_secret_') || privilegedJwt(value)) errors.push('privileged-browser-key')
    if (
      name.startsWith('VITE_SUPABASE_') &&
      !['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY', 'VITE_SUPABASE_ANON_KEY'].includes(
        name,
      )
    ) {
      errors.push('unknown-supabase-browser-variable')
    }
  }
  return [...new Set(errors)]
}

function filesUnder(root, dir = root) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    return entry.isDirectory() ? filesUnder(root, path) : [path]
  })
}

/** Apply staging-only noindex metadata without changing production source files. */
export function applyStagingIndexingPolicy(root) {
  const indexPath = join(root, 'index.html')
  const html = readFileSync(indexPath, 'utf8')
  const withoutRobots = html.replace(/<meta\b[^>]*\bname\s*=\s*["']robots["'][^>]*>/gi, '')
  const directive = '<meta name="robots" content="noindex, nofollow, noarchive">'
  const patched = withoutRobots.replace(/<head\b[^>]*>/i, (head) => `${head}\n    ${directive}`)
  if (patched === withoutRobots) throw new Error('Staging artifact has no HTML head element')
  writeFileSync(indexPath, patched)
  writeFileSync(join(root, 'robots.txt'), STAGING_ROBOTS)
}

/** Return only nonsecret, deterministic evidence about a freshly built staging bundle. */
export function verifyStagingArtifact(root, expectedPublishableKey) {
  const paths = filesUnder(root).filter((path) => !path.endsWith('staging-build-manifest.json'))
  const errors = []
  const indexPath = paths.find(
    (path) => relative(root, path).replaceAll('\\', '/') === 'index.html',
  )
  const robotsPath = paths.find(
    (path) => relative(root, path).replaceAll('\\', '/') === 'robots.txt',
  )
  if (!indexPath) {
    errors.push('missing-index')
  }
  const indexText = indexPath ? readFileSync(indexPath, 'utf8') : ''
  const robotsTags = indexText.match(/<meta\b[^>]*\bname\s*=\s*["']robots["'][^>]*>/gi) ?? []
  const robotsDirectives = robotsTags.map(
    (tag) => /\bcontent\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1]?.toLowerCase() ?? '',
  )
  const hasNoindexPolicy = robotsDirectives.some((value) => {
    const tokens = value.split(',').map((token) => token.trim())
    return ['noindex', 'nofollow', 'noarchive'].every((token) => tokens.includes(token))
  })
  if (!hasNoindexPolicy) errors.push('staging-robots-directive-missing')
  if (
    robotsDirectives.some((value) =>
      value
        .split(',')
        .map((token) => token.trim())
        .some((token) => ['index', 'follow'].includes(token)),
    )
  ) {
    errors.push('staging-robots-directive-conflict')
  }
  const robotsText = robotsPath ? readFileSync(robotsPath, 'utf8') : ''
  if (
    !robotsPath ||
    !/^User-agent:\s*\*\s*$/im.test(robotsText) ||
    !/^Allow:\s*\/\s*$/im.test(robotsText) ||
    /^(?:Sitemap|Disallow):/im.test(robotsText)
  ) {
    errors.push('staging-robots-file-invalid')
  }
  const digest = createHash('sha256')
  let stagingFound = false
  let expectedKeyFound = false
  for (const path of paths.sort()) {
    const contents = readFileSync(path)
    const text = contents.toString('utf8')
    digest.update(relative(root, path).replaceAll('\\', '/'))
    digest.update(contents)
    if (text.includes(STAGING_PROJECT)) stagingFound = true
    if (text.includes(expectedPublishableKey)) expectedKeyFound = true
    if (text.includes(PRODUCTION_PROJECT)) errors.push('production-reference-in-artifact')
    // The source intentionally contains the literal prefix in a rejection message.
    if (/sb_secret_[A-Za-z0-9_-]{12,}/.test(text)) errors.push('privileged-key-in-artifact')
    for (const candidate of text.match(/sb_publishable_[A-Za-z0-9_-]{12,}/g) ?? []) {
      if (candidate !== expectedPublishableKey) errors.push('unexpected-publishable-key')
    }
    for (const candidate of text.match(
      /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/g,
    ) ?? []) {
      if (privilegedJwt(candidate)) errors.push('privileged-key-in-artifact')
    }
  }
  if (!stagingFound) errors.push('staging-reference-missing')
  if (!expectedKeyFound) errors.push('expected-publishable-key-missing')
  return {
    errors: [...new Set(errors)],
    contentSha256: digest.digest('hex'),
    fileCount: paths.length,
  }
}
