import { expect, test, type Page } from '@playwright/test'

import { PRODUCTION_ORIGIN, PRODUCTION_PROJECT, STAGING_PROJECT, VIEWPORTS } from './target'

/**
 * What the deployed staging frontend serves, checked in a real browser.
 *
 * SCOPE, stated plainly because directive §19 and §20 both insist on it: this
 * file covers the **unauthenticated shell only**. It proves the harness reaches
 * the deployment, that the application boots rather than returning a fallback,
 * that nothing production-shaped or privileged is served to a browser, and that
 * the public pages survive every viewport §20 names.
 *
 * It is **not** evidence that any authenticated page works or is responsive.
 * §20: "Do not treat viewport screenshots of the sign-in page as evidence that
 * authenticated application pages are responsive." Authenticated journeys need
 * a QA identity with its own second factor and are separate work.
 *
 * `/` is the public marketing page. The application's sign-in form is at
 * `/sign-in`, and the second factor at `/sign-in/verify`.
 */

const SIGN_IN = '/sign-in'

/** Requests the page made, so a test can say where the app actually talked to. */
function recordRequests(page: Page) {
  const urls: string[] = []
  page.on('request', (request) => urls.push(request.url()))
  return urls
}

/** The JavaScript the page actually fetched. */
function scriptsAmong(urls: readonly string[]) {
  return [...new Set(urls.filter((url) => /\.js(\?|$)/.test(url)))]
}

/**
 * True when a JWT's payload claims the service role.
 *
 * Mirrors `privilegedJwt` in scripts/staging-build-guard.mjs deliberately: the
 * build refuses to produce such a bundle, and this refuses to accept one that
 * was served anyway.
 */
function isServiceRoleJwt(token: string) {
  const segments = token.split('.')
  if (segments.length !== 3) return false
  try {
    const payload: unknown = JSON.parse(
      Buffer.from(segments[1] ?? '', 'base64url').toString('utf8'),
    )
    return (payload as { role?: string } | null)?.role === 'service_role'
  } catch {
    return false
  }
}

test.describe('the deployed staging shell', () => {
  test('boots the application rather than serving a fallback', async ({ page }) => {
    const urls = recordRequests(page)
    const response = await page.goto('/', { waitUntil: 'networkidle' })

    expect(response?.status(), 'the document itself').toBe(200)
    await expect(page.locator('#root')).not.toBeEmpty()

    // Every script and stylesheet must be the real asset. The failure this
    // guards against is a 200 that is actually index.html handed back for a
    // missing asset, which leaves the page blank and the status reassuring.
    const assets = [...new Set(urls.filter((url) => /\.(js|css)(\?|$)/.test(url)))]
    expect(assets.length, 'the page loaded some assets').toBeGreaterThan(0)
    for (const url of assets) {
      const asset = await page.request.get(url)
      expect(asset.status(), url).toBe(200)
      const head = (await asset.text()).slice(0, 200).toLowerCase()
      expect(head, `${url} is an SPA fallback, not the asset`).not.toContain('<!doctype html')
    }
  })

  test('talks to staging and never to production', async ({ page }) => {
    const urls = recordRequests(page)
    await page.goto('/', { waitUntil: 'networkidle' })
    await page.goto(SIGN_IN, { waitUntil: 'networkidle' })

    const production = urls.filter(
      (url) => url.includes(PRODUCTION_PROJECT) || url.startsWith(PRODUCTION_ORIGIN),
    )
    expect(production, 'requests to production').toEqual([])

    for (const url of urls.filter((u) => u.includes('.supabase.co'))) {
      expect(url).toContain(STAGING_PROJECT)
    }
  })

  test('serves no usable privileged credential to the browser', async ({ page }) => {
    const urls = recordRequests(page)
    await page.goto('/', { waitUntil: 'networkidle' })
    await page.goto(SIGN_IN, { waitUntil: 'networkidle' })

    // Deliberately NOT a search for the strings "service_role" or "sb_secret_".
    // Both appear legitimately in the bundle: Pevvy's own environment validator
    // holds them to detect and refuse a secret key, and the Supabase client
    // holds them to recognise key prefixes. Matching the literal would fail on
    // the very code that prevents the leak. What matters is a usable credential,
    // so that is what is looked for.
    for (const url of scriptsAmong(urls)) {
      const body = await (await page.request.get(url)).text()
      const name = url.split('/').pop() ?? url

      const secretKeys = body.match(/sb_secret_[A-Za-z0-9_-]{10,}/g) ?? []
      expect(secretKeys, `${name} carries a secret key`).toEqual([])

      const jwts = body.match(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g)
      const privileged = (jwts ?? []).filter(isServiceRoleJwt)
      expect(privileged, `${name} carries a service-role token`).toEqual([])

      expect(body, `${name} names the production project`).not.toContain(PRODUCTION_PROJECT)
    }
  })

  test('routes to a sign-in form, which means it routed rather than merely painted', async ({
    page,
  }) => {
    await page.goto(SIGN_IN, { waitUntil: 'networkidle' })
    // A password field proves the router ran and chose a route, not just that
    // a bundle parsed. `/` is the marketing page and would not show one.
    await expect(page.locator('input[type="password"]').first()).toBeVisible()
    await expect(page.locator('input[type="email"]').first()).toBeVisible()
  })
})

test.describe('the public pages at every viewport §20 names', () => {
  for (const viewport of VIEWPORTS) {
    test(`do not scroll horizontally at ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })

      for (const [label, path] of [
        ['landing', '/'],
        ['sign-in', SIGN_IN],
      ] as const) {
        await page.goto(path, { waitUntil: 'networkidle' })
        if (label === 'sign-in') {
          await expect(page.locator('input[type="password"]').first()).toBeVisible()
        }

        const { scrollWidth, clientWidth } = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }))
        // One pixel of slack: sub-pixel layout rounding is not a defect.
        expect(
          scrollWidth,
          `${label} scrolls horizontally at ${viewport.name} (${scrollWidth} > ${clientWidth})`,
        ).toBeLessThanOrEqual(clientWidth + 1)

        await page.screenshot({
          path: `e2e-artifacts/${label}-${viewport.name}.png`,
          fullPage: true,
        })
      }
    })
  }
})
