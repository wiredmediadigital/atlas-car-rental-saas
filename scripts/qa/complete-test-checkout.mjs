/**
 * Completes a Stripe TEST-mode Checkout session so a QA agency stops being
 * read-only, then waits for the webhook to land in Pevvy.
 *
 * Pevvy refuses writes from an agency with no live subscription, which is
 * correct behaviour and not something to switch off for testing. The agency
 * therefore subscribes the way a real one does: the product's own billing
 * function opens a checkout session, this types Stripe's published test card
 * into Stripe's own page, and Pevvy learns about it from the webhook it
 * already handles. Nothing writes a subscription row directly.
 *
 *   node scripts/qa/complete-test-checkout.mjs <planKey>
 */
import { readFileSync } from 'node:fs'

import { chromium } from '@playwright/test'

import { assertTestCheckoutUrl, TEST_CARD } from './checkout-target.mjs'
import { createStagingAuth } from './auth-admin.mjs'
import { loadStagingEnv } from './staging-env.mjs'
import { MANIFEST_PATH, openSession } from './provision-identities.mjs'

const PLAN_KEY = process.argv[2] ?? 'starter_monthly'
const WEBHOOK_TIMEOUT_MS = 120_000

async function openCheckout(env, accessToken, organizationId) {
  const response = await fetch(env.supabaseUrl + '/functions/v1/billing', {
    method: 'POST',
    headers: {
      apikey: env.publishableKey,
      Authorization: 'Bearer ' + accessToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ action: 'checkout', organizationId, planKey: PLAN_KEY }),
  })
  const body = await response.json()
  if (!response.ok || !body.url) {
    throw new Error('checkout could not be opened: ' + JSON.stringify(body).slice(0, 300))
  }
  return assertTestCheckoutUrl(body.url)
}

async function subscriptionStatus(env, accessToken, organizationId) {
  const response = await fetch(env.supabaseUrl + '/functions/v1/billing', {
    method: 'POST',
    headers: {
      apikey: env.publishableKey,
      Authorization: 'Bearer ' + accessToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ action: 'status', organizationId }),
  })
  const body = await response.json().catch(() => ({}))
  return body?.subscription?.status ?? body?.status ?? null
}

async function payWithTestCard(url) {
  const browser = await chromium.launch()
  const page = await browser.newPage()
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })

    const fill = async (selector, value) => {
      const field = page.locator(selector).first()
      if ((await field.count()) === 0) return false
      await field.waitFor({ state: 'visible', timeout: 15_000 })
      await field.fill(value)
      return true
    }

    await fill('input#cardNumber', TEST_CARD.number)
    await fill('input#cardExpiry', TEST_CARD.expiry)
    await fill('input#cardCvc', TEST_CARD.cvc)
    await fill('input#billingName', TEST_CARD.name)
    await fill('input#billingPostalCode', TEST_CARD.postalCode)

    await page.locator('.SubmitButton, button[type="submit"]').first().click()
    // Stripe redirects to Pevvy's return URL once the payment is taken.
    await page.waitForURL((candidate) => !candidate.href.includes('checkout.stripe.com'), {
      timeout: 90_000,
    })
    return page.url()
  } finally {
    await browser.close()
  }
}

async function main() {
  const env = loadStagingEnv()
  const auth = createStagingAuth({
    supabaseUrl: env.supabaseUrl,
    serviceRoleKey: env.serviceRoleKey,
    publishableKey: env.publishableKey,
  })
  await auth.syncClock()

  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
  const owner = manifest.identities.find((identity) => identity.key === 'owner')
  const organizationId = manifest.tenants.primary.id
  const accessToken = await openSession(auth, owner)

  const already = await subscriptionStatus(env, accessToken, organizationId)
  if (already && already !== 'none') {
    console.log('already subscribed:', already)
    return
  }

  const url = await openCheckout(env, accessToken, organizationId)
  console.log('opened a Stripe TEST checkout session (cs_test_…)')

  const landed = await payWithTestCard(url)
  console.log('returned to', new URL(landed).origin + new URL(landed).pathname)

  const deadline = Date.now() + WEBHOOK_TIMEOUT_MS
  while (Date.now() < deadline) {
    const status = await subscriptionStatus(env, accessToken, organizationId)
    if (status && status !== 'none') {
      console.log('subscription recorded by webhook:', status)
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 3_000))
  }
  throw new Error('The payment went through but no subscription arrived within the timeout.')
}

await main()
