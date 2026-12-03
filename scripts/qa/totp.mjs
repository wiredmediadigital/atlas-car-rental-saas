/**
 * Time-based one-time passwords, RFC 6238, for the QA browser harness.
 *
 * Pevvy requires a verified second factor for every user, enforced in the
 * database. An automated test therefore has to present a real code. It gets one
 * the same way a phone does: the QA identity enrols a TOTP factor, the harness
 * keeps that factor's own secret, and derives the current code from it.
 *
 * This satisfies the second factor. It does not weaken or bypass it: without
 * the secret the code cannot be produced, and the secret belongs to a QA
 * identity created for the purpose and to no one else. No production identity,
 * and no real person's factor, is ever involved.
 *
 * Deliberately dependency-free — node:crypto has everything, and a QA harness
 * is a poor reason to add a package to a financial application.
 */
import { createHmac } from 'node:crypto'

/** RFC 4648 base32, which is how an authenticator secret is written down. */
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

/** Seconds in one code's life. Supabase issues 30-second TOTP. */
export const DEFAULT_PERIOD_SECONDS = 30

/** Digits in a code. */
export const DEFAULT_DIGITS = 6

/**
 * Bytes from a base32 secret, ignoring padding, spaces and case — all three
 * appear in secrets copied out of a QR code or an enrolment response.
 */
export function base32Decode(secret) {
  const clean = String(secret)
    .toUpperCase()
    .replace(/[=\s-]/g, '')
  if (clean.length === 0) throw new Error('TOTP secret is empty')
  let bits = 0
  let value = 0
  const out = []
  for (const character of clean) {
    const index = BASE32_ALPHABET.indexOf(character)
    if (index === -1)
      throw new Error(`TOTP secret has a character that is not base32: ${character}`)
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      bits -= 8
      out.push((value >>> bits) & 0xff)
    }
  }
  return Buffer.from(out)
}

/** The counter a given instant falls in. */
export function counterAt(epochMilliseconds, periodSeconds = DEFAULT_PERIOD_SECONDS) {
  return Math.floor(epochMilliseconds / 1000 / periodSeconds)
}

/**
 * The HOTP value for one counter (RFC 4226 §5.3): HMAC, dynamic truncation,
 * then the low `digits` decimal places, zero-padded.
 */
export function hotp(keyBytes, counter, { digits = DEFAULT_DIGITS, algorithm = 'sha1' } = {}) {
  const message = Buffer.alloc(8)
  // A counter outside 2^53 cannot arise from a real clock, so the high word is
  // written from the float rather than with BigInt.
  message.writeUInt32BE(Math.floor(counter / 2 ** 32), 0)
  message.writeUInt32BE(counter >>> 0, 4)

  const digest = createHmac(algorithm, keyBytes).update(message).digest()
  const offset = digest[digest.length - 1] & 0x0f
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff)
  return String(binary % 10 ** digits).padStart(digits, '0')
}

/**
 * The code for a base32 secret at an instant. `atMilliseconds` is required
 * rather than defaulted to the clock, so a test states the time it means.
 */
export function totp(
  secret,
  atMilliseconds,
  { digits = DEFAULT_DIGITS, periodSeconds = DEFAULT_PERIOD_SECONDS, algorithm = 'sha1' } = {},
) {
  return hotp(base32Decode(secret), counterAt(atMilliseconds, periodSeconds), { digits, algorithm })
}

/** Milliseconds until the current code expires — how long a harness may reuse it. */
export function millisecondsRemaining(atMilliseconds, periodSeconds = DEFAULT_PERIOD_SECONDS) {
  const period = periodSeconds * 1000
  return period - (atMilliseconds % period)
}

/**
 * The current code, and a code that will still be current for at least
 * `minimumMilliseconds`. A harness that types a code with two seconds left
 * watches it be rejected, which reads as a broken login rather than a slow one.
 */
export function totpForTyping(
  secret,
  atMilliseconds,
  { minimumMilliseconds = 5_000, periodSeconds = DEFAULT_PERIOD_SECONDS, ...rest } = {},
) {
  const remaining = millisecondsRemaining(atMilliseconds, periodSeconds)
  const useNext = remaining < minimumMilliseconds
  const at = useNext ? atMilliseconds + remaining : atMilliseconds
  return {
    code: totp(secret, at, { periodSeconds, ...rest }),
    waitMilliseconds: useNext ? remaining : 0,
    validForMilliseconds: useNext ? periodSeconds * 1000 : remaining,
  }
}
