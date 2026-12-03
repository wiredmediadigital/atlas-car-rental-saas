/**
 * What the QA harness is allowed to drive a card through.
 *
 * The harness completes a Stripe Checkout session so a QA agency has a
 * subscription and is not read-only. That is a payment flow, so the guard is
 * narrow on purpose: only Stripe's own hosted checkout, and only a session
 * whose id marks it as test mode. A live session is refused outright, and no
 * card number other than Stripe's published test card is ever typed.
 */

export const STRIPE_CHECKOUT_HOST = 'checkout.stripe.com'

/** Stripe's published test card. It is not a real instrument. */
export const TEST_CARD = {
  number: '4242424242424242',
  expiry: '12 / 34',
  cvc: '123',
  name: 'Pevvy QA Automation',
  postalCode: '94105',
}

export function assertTestCheckoutUrl(raw) {
  if (typeof raw !== 'string' || raw === '') {
    throw new Error('Checkout refused: no URL was given.')
  }

  let url
  try {
    url = new URL(raw)
  } catch {
    throw new Error('Checkout refused: that is not a URL.')
  }

  if (url.protocol !== 'https:') {
    throw new Error('Checkout refused: the checkout URL must be https.')
  }
  if (url.hostname !== STRIPE_CHECKOUT_HOST) {
    throw new Error('Checkout refused: ' + url.hostname + ' is not Stripe hosted checkout.')
  }
  // The session id carries the mode. `cs_live_` is refused before a browser
  // is ever opened, because by then a card is one click away.
  if (/\bcs_live_/.test(raw)) {
    throw new Error('Checkout refused: that is a LIVE Stripe session.')
  }
  if (!/\bcs_test_/.test(raw)) {
    throw new Error('Checkout refused: the session is not marked as test mode.')
  }
  return raw
}
