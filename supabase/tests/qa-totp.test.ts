// @vitest-environment node
/**
 * The QA harness's second-factor code generator, checked against RFC 6238's
 * own test vectors rather than against itself.
 *
 * Pevvy requires a verified second factor for every user. An automated browser
 * test presents a real code derived from a QA identity's own enrolled secret —
 * the same arithmetic a phone does. If this file is wrong, the harness cannot
 * sign in, which is a far better failure than one that signs in anyway.
 */
import { describe, expect, it } from 'vitest'

import {
  base32Decode,
  counterAt,
  DEFAULT_PERIOD_SECONDS,
  hotp,
  millisecondsRemaining,
  totp,
  totpForTyping,
} from '../../scripts/qa/totp.mjs'

/** RFC 6238 Appendix B: the ASCII secret "12345678901234567890", base32-encoded. */
const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

describe('base32Decode', () => {
  it('decodes the RFC 6238 secret back to its ASCII bytes', () => {
    expect(base32Decode(RFC_SECRET).toString('utf8')).toBe('12345678901234567890')
  })

  it('ignores padding, spaces, hyphens and case, as copied secrets carry all four', () => {
    const messy = 'gezd gnbv-gy3t qojq gezd gnbv-gy3t qojq=='
    expect(base32Decode(messy)).toEqual(base32Decode(RFC_SECRET))
  })

  it('refuses an empty secret rather than returning an empty key', () => {
    expect(() => base32Decode('   ')).toThrow(/empty/i)
  })

  it('names the character that is not base32', () => {
    expect(() => base32Decode('GEZD1NBV')).toThrow(/not base32: 1/)
  })
})

describe('totp against the RFC 6238 test vectors', () => {
  // Appendix B, SHA-1 rows. The 6-digit code is the low six digits of the
  // published 8-digit one, because truncation is a modulo.
  const vectors: ReadonlyArray<[seconds: number, eight: string]> = [
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
    [20000000000, '65353130'],
  ]

  for (const [seconds, eight] of vectors) {
    it(`matches the published code at T=${seconds}`, () => {
      expect(totp(RFC_SECRET, seconds * 1000, { digits: 8 })).toBe(eight)
      expect(totp(RFC_SECRET, seconds * 1000)).toBe(eight.slice(-6))
    })
  }

  // T=59s falls in counter 1, which runs from 30,000ms to 59,999ms inclusive.
  it('still matches at the very last millisecond of that step', () => {
    expect(totp(RFC_SECRET, 59_999, { digits: 8 })).toBe('94287082')
  })

  it('has moved on one millisecond later', () => {
    expect(totp(RFC_SECRET, 60_000, { digits: 8 })).not.toBe('94287082')
  })

  it('held the same code from the first millisecond of that step', () => {
    expect(totp(RFC_SECRET, 30_000, { digits: 8 })).toBe('94287082')
  })
})

describe('counterAt', () => {
  it('counts 30-second steps from the epoch', () => {
    expect(counterAt(0)).toBe(0)
    expect(counterAt(29_999)).toBe(0)
    expect(counterAt(30_000)).toBe(1)
    expect(counterAt(59_000)).toBe(1)
  })

  it('honours a different period', () => {
    expect(counterAt(60_000, 60)).toBe(1)
  })

  it('defaults to the 30 seconds Supabase issues', () => {
    expect(DEFAULT_PERIOD_SECONDS).toBe(30)
  })
})

describe('hotp', () => {
  it('pads a short value to the full width rather than returning fewer digits', () => {
    // Searched for a counter whose code is short; padding is what makes a code
    // typable, so it is asserted directly rather than hoped for.
    const key = base32Decode(RFC_SECRET)
    for (let counter = 0; counter < 500; counter += 1) {
      expect(hotp(key, counter)).toMatch(/^\d{6}$/)
    }
  })

  it('produces a different code for the next counter', () => {
    const key = base32Decode(RFC_SECRET)
    expect(hotp(key, 1)).not.toBe(hotp(key, 2))
  })
})

describe('millisecondsRemaining', () => {
  it('is the full period at the start of a step', () => {
    expect(millisecondsRemaining(30_000)).toBe(30_000)
  })

  it('is one millisecond at the end of a step', () => {
    expect(millisecondsRemaining(59_999)).toBe(1)
  })
})

describe('totpForTyping', () => {
  it('returns the current code when there is comfortably time to type it', () => {
    const at = 30_000 // a fresh step
    const { code, waitMilliseconds, validForMilliseconds } = totpForTyping(RFC_SECRET, at)
    expect(code).toBe(totp(RFC_SECRET, at))
    expect(waitMilliseconds).toBe(0)
    expect(validForMilliseconds).toBe(30_000)
  })

  it('reaches for the next code when the current one is about to expire', () => {
    const at = 59_000 // one second left
    const { code, waitMilliseconds } = totpForTyping(RFC_SECRET, at)
    expect(waitMilliseconds).toBe(1_000)
    expect(code).toBe(totp(RFC_SECRET, 60_000))
    expect(code).not.toBe(totp(RFC_SECRET, at))
  })

  it('says how long the caller must wait before that next code is live', () => {
    const { waitMilliseconds, validForMilliseconds } = totpForTyping(RFC_SECRET, 59_500)
    expect(waitMilliseconds).toBe(500)
    expect(validForMilliseconds).toBe(30_000)
  })

  it('honours a caller that wants more typing room than the default', () => {
    const { waitMilliseconds } = totpForTyping(RFC_SECRET, 45_000, {
      minimumMilliseconds: 20_000,
    })
    expect(waitMilliseconds).toBe(15_000)
  })
})
