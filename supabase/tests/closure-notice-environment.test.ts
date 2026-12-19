// @vitest-environment node
/**
 * Which deployment sent a closure notice, and what that changes.
 *
 * The problem these tests pin: a staging closure notice was indistinguishable
 * from a production one, and the operator message is an INSTRUCTION — "cancel it
 * in Stripe". Both environments use Stripe test credentials, but the operator
 * reading the mail does not; acting on a staging notice in the live dashboard
 * ends a real customer's subscription.
 *
 * Each test names a behaviour whose removal would fail it. The production cases
 * are here too, because "production is unchanged" is the load-bearing half.
 */
import { describe, expect, it, vi } from 'vitest'

import {
  resolveEnvironmentLabel,
  sendClosureNotices,
  type NoticeConfig,
  type NoticeDeps,
  type PendingNotice,
  type PendingRestoreNotice,
} from '../functions/_shared/closure-notice.ts'

const transport = { provider: 'resend', apiKey: 'key', from: 'Pevvy <no-reply@example.test>' }
const OPERATOR = 'hello@pevvy.io'

const notice: PendingNotice = {
  organizationId: '11111111-1111-4111-8111-111111111111',
  organizationName: 'Atlas Rentals',
  requestedByName: 'Sara Bennani',
  requestedAt: '2026-11-10T10:00:00.000Z',
  purgeAfter: '2026-12-10T10:00:00.000Z',
  sendMembers: true,
  sendOperator: true,
  recipients: ['owner@atlas.test'],
}

const restore: PendingRestoreNotice = {
  organizationId: notice.organizationId,
  organizationName: 'Atlas Rentals',
  restoredAt: '2026-11-12T09:30:00.000Z',
  closingAgain: false,
}

interface Sent {
  to: string[]
  subject: string
  text: string
  html: string
}

function configFor(environment: string | null): NoticeConfig {
  return {
    transport,
    operatorAddress: OPERATOR,
    appOrigin: new URL('https://app.example.test'),
    environment,
  }
}

function harness(pending: PendingNotice[], restores: PendingRestoreNotice[] = []) {
  const sent: Sent[] = []
  const deps: NoticeDeps = {
    listPending: () => Promise.resolve(pending),
    listRestorePending: () => Promise.resolve(restores),
    record: () => Promise.resolve(),
    recordRestore: () => Promise.resolve(),
  }
  const send = vi.fn((_url: unknown, init?: RequestInit) => {
    sent.push(JSON.parse(init?.body as string) as Sent)
    return Promise.resolve(new Response('{}', { status: 200 }))
  }) as unknown as typeof fetch
  return { deps, send, sent }
}

const operatorOf = (sent: Sent[]): Sent => sent.find((m) => m.to[0] === OPERATOR)!
const membersOf = (sent: Sent[]): Sent => sent.find((m) => m.to[0] !== OPERATOR)!

describe('resolveEnvironmentLabel', () => {
  it('treats an absent, blank or production setting as production', () => {
    // Production carries no such variable today. If any of these stopped
    // returning null, deploying this change would alter production's email.
    expect(resolveEnvironmentLabel(undefined)).toBeNull()
    expect(resolveEnvironmentLabel('')).toBeNull()
    expect(resolveEnvironmentLabel('   ')).toBeNull()
    expect(resolveEnvironmentLabel('production')).toBeNull()
    expect(resolveEnvironmentLabel('Production')).toBeNull()
    expect(resolveEnvironmentLabel(' PRODUCTION ')).toBeNull()
  })

  it('treats anything else as a non-production deployment', () => {
    expect(resolveEnvironmentLabel('staging')).toBe('STAGING')
    expect(resolveEnvironmentLabel('Preview')).toBe('PREVIEW')
    // A typo must fail towards "this is a test", never towards "this is live".
    expect(resolveEnvironmentLabel('prodcution')).toBe('PRODCUTION')
  })

  it('cannot inject a second header line into a subject', () => {
    // The label is pasted into a Subject:. A newline there is header injection.
    const label = resolveEnvironmentLabel('staging\r\nBcc: attacker@example.test')
    expect(label).not.toMatch(/[\r\n]/)
    expect(label).toBe('STAGING BCC ATTACKER EXA')
  })

  it('bounds the label so a subject stays a subject', () => {
    expect(resolveEnvironmentLabel('x'.repeat(200))).toHaveLength(24)
  })
})

describe('the operator notice on production', () => {
  it('still asks for the Stripe cancellation and carries no environment marker', async () => {
    const h = harness([notice])
    await sendClosureNotices(h.deps, configFor(null), h.send)

    const m = operatorOf(h.sent)
    expect(m.subject).toBe('Account closure: Atlas Rentals is closing')
    expect(m.text).toContain('cancel it in Stripe')
    expect(m.text).not.toMatch(/TEST ONLY/)
  })
})

describe('the operator notice off production', () => {
  it('names the environment in the subject', async () => {
    const h = harness([notice])
    await sendClosureNotices(h.deps, configFor('STAGING'), h.send)

    expect(operatorOf(h.sent).subject).toBe(
      '[STAGING — TEST ONLY] Account closure: Atlas Rentals is closing',
    )
  })

  it('replaces the Stripe instruction rather than merely prefixing it', async () => {
    // The whole finding. An operator who skims to the instruction never reads a
    // banner, so the instruction itself must not survive off production.
    const h = harness([notice])
    await sendClosureNotices(h.deps, configFor('STAGING'), h.send)

    const m = operatorOf(h.sent)
    expect(m.text).not.toMatch(/cancel it in Stripe/)
    expect(m.text).not.toMatch(/cancel its own subscription/)
    expect(m.text).toContain('Do not touch Stripe for this.')
  })

  it('forbids production customer and subscription operations in the body', async () => {
    const h = harness([notice])
    await sendClosureNotices(h.deps, configFor('STAGING'), h.send)

    const m = operatorOf(h.sent)
    expect(m.text).toContain('STAGING — TEST ONLY.')
    expect(m.text).toMatch(/Do not cancel, refund or alter any customer subscription/)
    expect(m.text).toMatch(/do not delete, restore or contact any real customer account/)
  })

  it('still names the agency and its purge date, so the notice stays useful', async () => {
    const h = harness([notice])
    await sendClosureNotices(h.deps, configFor('STAGING'), h.send)

    const m = operatorOf(h.sent)
    expect(m.text).toContain('Atlas Rentals')
    expect(m.text).toContain('2026-12-10')
    expect(m.text).toContain(notice.organizationId)
  })
})

describe('the other two messages off production', () => {
  it('marks the notice to owners and administrators', async () => {
    const h = harness([notice])
    await sendClosureNotices(h.deps, configFor('STAGING'), h.send)

    const m = membersOf(h.sent)
    expect(m.subject).toContain('[STAGING — TEST ONLY]')
    expect(m.text).toContain('STAGING — TEST ONLY.')
  })

  it('marks the restore notice to the operator', async () => {
    const h = harness([], [restore])
    await sendClosureNotices(h.deps, configFor('STAGING'), h.send)

    const m = operatorOf(h.sent)
    expect(m.subject).toBe('[STAGING — TEST ONLY] Account closure withdrawn: Atlas Rentals')
    expect(m.text).toContain('STAGING — TEST ONLY.')
  })
})
