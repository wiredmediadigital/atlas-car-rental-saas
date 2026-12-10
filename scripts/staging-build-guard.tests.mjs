import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import {
  STAGING_URL,
  applyStagingIndexingPolicy,
  validateStagingEnvironment,
  verifyStagingArtifact,
} from './staging-build-guard.mjs'

const valid = {
  PEVVY_STAGING_BUILD_INTENT: 'approved-local-build',
  VITE_SUPABASE_URL: STAGING_URL,
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_test_only',
}

test('staging intent, effective URL and browser key are required', () => {
  assert.deepEqual(validateStagingEnvironment(valid), [])
  for (const changes of [
    { PEVVY_STAGING_BUILD_INTENT: '' },
    { VITE_SUPABASE_URL: '' },
    { VITE_SUPABASE_URL: 'https://ysnumxtzcgzyabrghxwq.supabase.co' },
    { VITE_SUPABASE_URL: 'https://yeklucfthspvejlkffln.supabase.co.evil.test' },
    { VITE_SUPABASE_URL: 'not-a-url' },
    { VITE_SUPABASE_PUBLISHABLE_KEY: '' },
    { VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_synthetic_test_only' },
    { VITE_SUPABASE_ANON_KEY: 'synthetic-conflict' },
    { VITE_SUPABASE_EXTRA_KEY: 'synthetic-conflict' },
    { VITE_MAP_STYLE_URL: 'https://ysnumxtzcgzyabrghxwq.example.test' },
  ]) {
    assert.notDeepEqual(validateStagingEnvironment({ ...valid, ...changes }), [])
  }
})

test('artifact verification rejects wrong projects and credential-shaped keys', () => {
  const root = mkdtempSync(join(tmpdir(), 'pevvy-staging-guard-'))
  try {
    mkdirSync(join(root, 'assets'))
    writeFileSync(
      join(root, 'index.html'),
      '<html><head><meta name="robots" content="noindex, nofollow, noarchive"></head></html>',
    )
    writeFileSync(join(root, 'robots.txt'), 'User-agent: *\nAllow: /\n')
    const asset = join(root, 'assets', 'app.js')
    writeFileSync(
      asset,
      `const url='${STAGING_URL}';const key='${valid.VITE_SUPABASE_PUBLISHABLE_KEY}';const prefix='sb_secret_';`,
    )
    assert.deepEqual(verifyStagingArtifact(root, valid.VITE_SUPABASE_PUBLISHABLE_KEY).errors, [])

    writeFileSync(asset, 'const url="https://ysnumxtzcgzyabrghxwq.supabase.co";')
    assert.ok(
      verifyStagingArtifact(root, valid.VITE_SUPABASE_PUBLISHABLE_KEY).errors.includes(
        'production-reference-in-artifact',
      ),
    )

    writeFileSync(asset, `const url='${STAGING_URL}';const key='sb_secret_synthetic_test_only';`)
    assert.ok(
      verifyStagingArtifact(root, valid.VITE_SUPABASE_PUBLISHABLE_KEY).errors.includes(
        'privileged-key-in-artifact',
      ),
    )

    writeFileSync(asset, 'const unrelated=true;')
    assert.ok(
      verifyStagingArtifact(root, valid.VITE_SUPABASE_PUBLISHABLE_KEY).errors.includes(
        'staging-reference-missing',
      ),
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('staging artifact requires noindex metadata and a crawlable robots policy', () => {
  const root = mkdtempSync(join(tmpdir(), 'pevvy-staging-indexing-'))
  try {
    mkdirSync(join(root, 'assets'))
    writeFileSync(
      join(root, 'index.html'),
      '<html><head><meta name="robots" content="index, follow"></head></html>',
    )
    writeFileSync(
      join(root, 'robots.txt'),
      'User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nAllow: /\nSitemap: https://pevvy.io/sitemap.xml\n',
    )
    writeFileSync(
      join(root, 'assets', 'app.js'),
      `const url='${STAGING_URL}';const key='${valid.VITE_SUPABASE_PUBLISHABLE_KEY}';`,
    )

    const errors = verifyStagingArtifact(root, valid.VITE_SUPABASE_PUBLISHABLE_KEY).errors
    assert.ok(errors.includes('staging-robots-directive-missing'))
    assert.ok(errors.includes('staging-robots-directive-conflict'))
    assert.ok(errors.includes('staging-robots-file-invalid'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('staging indexing policy is artifact-local and leaves production SEO files unchanged', () => {
  const productionRobotsPath = new URL('../public/robots.txt', import.meta.url)
  const before = readFileSync(productionRobotsPath, 'utf8')
  const root = mkdtempSync(join(tmpdir(), 'pevvy-staging-isolation-'))
  try {
    writeFileSync(join(root, 'index.html'), '<html><head></head></html>')
    writeFileSync(join(root, 'robots.txt'), 'User-agent: *\nAllow: /\n')
    applyStagingIndexingPolicy(root)
    assert.equal(readFileSync(productionRobotsPath, 'utf8'), before)
    assert.match(readFileSync(join(root, 'index.html'), 'utf8'), /noindex, nofollow, noarchive/)
    assert.equal(readFileSync(join(root, 'robots.txt'), 'utf8'), 'User-agent: *\nAllow: /\n')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
