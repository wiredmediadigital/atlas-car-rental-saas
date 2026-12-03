// @vitest-environment node
/**
 * The guard on what a card may be typed into.
 *
 * A QA agency needs a subscription or Pevvy keeps its records read-only, and
 * the honest way to get one is the product's own checkout. That makes this
 * the only place in the repository where a card number and a payment page
 * meet, so the guard is pinned here: Stripe's own host, and a session whose
 * id says test mode. A live session is refused before a browser opens.
 */
import { describe, expect, it } from 'vitest'

import { TEST_CARD, assertTestCheckoutUrl } from '../../scripts/qa/checkout-target.mjs'

const TEST_SESSION = 'https://checkout.stripe.com/c/pay/cs_test_a1b2c3d4e5#fragment'

describe('assertTestCheckoutUrl accepts', () => {
  it('a Stripe test session', () => {
    expect(assertTestCheckoutUrl(TEST_SESSION)).toBe(TEST_SESSION)
  })

  it('the newer /g/pay session path', () => {
    const url = 'https://checkout.stripe.com/g/pay/cs_test_zzz#frag'
    expect(assertTestCheckoutUrl(url)).toBe(url)
  })
})

describe('assertTestCheckoutUrl refuses', () => {
  it('a live session, which is the one that would take real money', () => {
    expect(() => assertTestCheckoutUrl('https://checkout.stripe.com/c/pay/cs_live_abc')).toThrow(
      /LIVE/,
    )
  })

  it('a session with no mode marking, rather than assuming it is a test', () => {
    expect(() => assertTestCheckoutUrl('https://checkout.stripe.com/c/pay/session123')).toThrow(
      /test mode/i,
    )
  })

  it('a host that merely looks like Stripe', () => {
    expect(() =>
      assertTestCheckoutUrl('https://checkout.stripe.com.evil.test/c/pay/cs_test_abc'),
    ).toThrow(/not Stripe hosted checkout/i)
  })

  it('a Stripe subdomain that is not hosted checkout', () => {
    expect(() => assertTestCheckoutUrl('https://dashboard.stripe.com/cs_test_abc')).toThrow(
      /not Stripe hosted checkout/i,
    )
  })

  it('plain http', () => {
    expect(() => assertTestCheckoutUrl('http://checkout.stripe.com/c/pay/cs_test_abc')).toThrow(
      /https/i,
    )
  })

  it('something that is not a URL at all', () => {
    expect(() => assertTestCheckoutUrl('cs_test_abc')).toThrow(/not a URL/i)
    expect(() => assertTestCheckoutUrl('')).toThrow(/no URL/i)
  })
})

describe('the card the harness is allowed to type', () => {
  it('is Stripe published test number and nothing else', () => {
    // 4242…4242 is documented by Stripe as a test card. It is not an
    // instrument, and no other number appears anywhere in this repository.
    expect(TEST_CARD.number).toBe('4242424242424242')
  })

  it('carries no real cardholder identity', () => {
    expect(TEST_CARD.name).toMatch(/QA/i)
  })
})
