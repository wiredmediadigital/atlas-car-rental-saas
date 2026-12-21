/**
 * The emails sent when an agency asks to close.
 *
 * Two messages, and they matter for different reasons.
 *
 *   MEMBERS. Every owner and administrator is told the moment it is requested,
 *   so a closure can never be quiet. It says what happened, when the data will
 *   be purged, and that anyone who owns or administers the agency can take it
 *   back from Settings.
 *
 *   OPERATOR. Adera Labs is told a closure happened, as a backstop. The agency
 *   is asked to cancel its own Stripe subscription from Manage billing; nothing
 *   cancels it automatically, by design, so that restoring stays a clean undo.
 *   The purge refuses to run while a subscription is live, so this message is
 *   how the operator learns which agency to look at if it is still live by the
 *   purge date.
 *
 *   OPERATOR, ON RESTORE. When an agency is restored the operator is told the
 *   closure was withdrawn, so the earlier message is not acted on, and that a
 *   subscription which was already cancelled has to be restarted by a person:
 *   restoring does not bring billing back and nothing here touches Stripe.
 *   Owners and administrators are NOT emailed on restore (they get the in-app
 *   notification written by organization_restore).
 *
 * THIS MODULE DECIDES NOTHING ABOUT WHO MAY SEND. It sends what the database says
 * is pending (see closure_notices_pending) and reports what it observed. A failed
 * email must never block or undo a closure request, so nothing here throws on a
 * delivery failure: it records `failed` and the next attempt tries again.
 *
 * NOTHING HERE LOGS, RETURNS OR RECORDS AN ADDRESS, A MESSAGE BODY OR A KEY. The
 * detail written back to the database is a category sentence assembled from
 * constants.
 */

import {
  PRODUCT_NAME,
  type EmailDocument,
  renderEmailHtml,
  renderEmailText,
} from './email-layout.ts'
import { isAuthorizedRunner } from './account-closure.ts'
import {
  deliverMessage,
  type DeliveryOutcome,
  type DeliveryState,
  type EmailTransportConfig,
} from './team-email.ts'

export type NoticeCaller = 'runner' | 'user' | 'refused'

/**
 * Who is calling. The runner secret (the same one the purge runner uses) means
 * the scheduled drain over every agency; any other bearer token is a user
 * session that the caller must still verify; no bearer token is refused.
 * An unset or short secret can never produce 'runner'.
 */
export function resolveNoticeCaller(authorization: string | null, secret: string): NoticeCaller {
  if (authorization === null || !/^Bearer\s+\S+/i.test(authorization.trim())) return 'refused'
  return isAuthorizedRunner(authorization, secret) ? 'runner' : 'user'
}

/**
 * The deployment's own name, from deployment configuration.
 *
 * This helper formats an already validated deployment label. The request
 * handler validates the explicit environment and its Supabase project before
 * using it; missing, invalid or mismatched configuration fails closed there.
 *
 * ANYTHING ELSE IS NOT PRODUCTION. A typo therefore marks a deployment as a test
 * environment rather than silently promoting it to production, which is the way
 * round that fails safe: a production notice wrongly marked TEST ONLY is a
 * confused operator, a test notice wrongly unmarked is a cancelled subscription
 * belonging to a real customer.
 *
 * The label is squeezed onto one line, folded to upper case and cut short,
 * because it is pasted into a subject: a newline in a subject is header
 * injection, and the value is configuration, not a constant.
 */
export function resolveEnvironmentLabel(raw: string | undefined): string | null {
  const cleaned = (raw ?? '')
    .replace(/[^A-Za-z0-9 _-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24)
  if (cleaned === '') return null
  if (cleaned.toLowerCase() === 'production') return null
  return cleaned.toUpperCase()
}

export type NoticeEnvironmentResolution =
  { readonly ok: true; readonly environment: string | null } | { readonly ok: false }

/**
 * Validate deployment identity before the handler reads owed notices or sends
 * email. The label is server configuration, but still has to match this
 * function's actual Supabase project. Missing, unknown and cross-project
 * settings refuse the operation rather than silently producing production
 * wording for a staging notice.
 */
export function resolveNoticeEnvironment(
  raw: string | undefined,
  supabaseUrl: string,
): NoticeEnvironmentResolution {
  const value = raw?.trim().toLowerCase()
  if (value !== 'staging' && value !== 'production') return { ok: false }

  let projectRef: string | undefined
  try {
    const url = new URL(supabaseUrl)
    if (
      url.protocol !== 'https:' ||
      url.pathname !== '/' ||
      url.search !== '' ||
      url.hash !== '' ||
      url.username !== '' ||
      url.password !== '' ||
      url.port !== ''
    ) {
      return { ok: false }
    }
    projectRef = url.hostname.match(/^([a-z0-9]+)\.supabase\.co$/)?.[1]
  } catch {
    return { ok: false }
  }

  const expectedProjectRef = value === 'staging' ? 'yeklucfthspvejlkffln' : 'ysnumxtzcgzyabrghxwq'
  if (projectRef !== expectedProjectRef) return { ok: false }

  return { ok: true, environment: value === 'production' ? null : 'STAGING' }
}

/** The subject marker. Production (null) adds nothing at all. */
function markSubject(subject: string, environment: string | null): string {
  return environment === null ? subject : `[${environment} — TEST ONLY] ${subject}`
}

/**
 * The paragraph that leads every non-production message. It says where the
 * message came from and forbids the production operations the production
 * message asks for, because the two messages are otherwise indistinguishable
 * and the production one is an instruction to cancel a subscription.
 */
function environmentBanner(environment: string): EmailDocument['paragraphs'][number] {
  return [
    { strong: `${environment} — TEST ONLY.` },
    ' This message was sent by the ',
    { strong: environment },
    ` deployment of ${PRODUCT_NAME}, not by the live service. It concerns test data only.`,
    ' Do not cancel, refund or alter any customer subscription, and do not delete, restore or',
    ' contact any real customer account on account of it.',
  ]
}

/** The non-production message is the production one behind its banner. */
function withEnvironment(document: EmailDocument, environment: string | null): EmailDocument {
  if (environment === null) return document
  return {
    ...document,
    preheader: `${environment} — TEST ONLY. ${document.preheader ?? ''}`.trim(),
    paragraphs: [environmentBanner(environment), ...document.paragraphs],
  }
}

export interface PendingNotice {
  readonly organizationId: string
  readonly organizationName: string
  readonly requestedByName: string
  /**
   * WHICH CLOSURE THIS IS: the agency's closure_requested_at, handed straight
   * back when the outcome is recorded. An agency can be restored and closed
   * again between reading this list and recording what the provider said, and
   * without this the outcome would land on the new closure -- marking a notice
   * sent that nobody has sent.
   */
  readonly requestedAt: string
  /** ISO timestamp of the earliest purge. */
  readonly purgeAfter: string
  readonly sendMembers: boolean
  readonly sendOperator: boolean
  readonly recipients: readonly string[]
}

/**
 * An operator notice that a closure was withdrawn. Carries no address: the
 * operator is the only recipient, and its address is server configuration.
 */
export interface PendingRestoreNotice {
  readonly organizationId: string
  readonly organizationName: string
  /**
   * WHICH RESTORE THIS IS: the agency's closure_restored_at, handed straight back
   * when the outcome is recorded, so a later restore cannot be marked sent by an
   * outcome that was for an earlier one.
   */
  readonly restoredAt: string
  /**
   * The agency is closing again as of this read. The email asserts that the
   * agency is working, so the sender sends only when this is false at send time.
   */
  readonly closingAgain: boolean
}

export interface RestoreDeliveryUpdate {
  readonly state: 'accepted_by_provider' | 'failed' | 'not_configured'
  readonly detail: string
}

export interface DeliveryUpdate {
  readonly members?: DeliveryState
  readonly operator?: DeliveryState
  readonly detail?: string
}

export interface NoticeDeps {
  /**
   * The closure notices owed: every agency, or the one named. Called again for
   * one agency immediately before each send, to verify the notice is still owed.
   */
  listPending(organizationId?: string): Promise<readonly PendingNotice[]>
  /** Takes the whole notice, because the outcome is recorded against ITS closure. */
  record(notice: PendingNotice, update: DeliveryUpdate): Promise<void>
  /**
   * The operator notices owed because an agency was restored: every agency, or
   * the one named. Called again for one agency immediately before each send, to
   * verify the claim the email is about to make.
   */
  listRestorePending(organizationId?: string): Promise<readonly PendingRestoreNotice[]>
  /** Takes the whole notice, because the outcome is recorded against ITS restore. */
  recordRestore(notice: PendingRestoreNotice, update: RestoreDeliveryUpdate): Promise<void>
}

export interface NoticeConfig {
  readonly transport: EmailTransportConfig
  /** Where the operator backstop notice goes. Server configuration, never `VITE_`. */
  readonly operatorAddress: string | undefined
  /** The application's own origin, for the restore link. Null omits the link. */
  readonly appOrigin: URL | null
  /**
   * WHICH DEPLOYMENT SENT THIS. Null is production and is the only value that
   * produces the message exactly as production has always sent it. Any other
   * value is a non-production deployment and marks every message it sends.
   *
   * It comes from `resolveEnvironmentLabel` over a deployment secret, never from
   * a request: a caller that could name its own environment could ask a staging
   * deployment to send an unmarked production-looking notice, or, worse, ask
   * production to send one marked TEST ONLY so a real closure is ignored.
   */
  readonly environment: string | null
}

export interface NoticeReport {
  readonly organizations: number
  /**
   * Operator notices attempted this run that the provider did not accept (or that
   * had nowhere to go). The scheduled drain turns a non-zero count into a failed
   * job: the operator email is the only way the operator learns of a closure.
   */
  readonly operatorUndelivered: number
}

const MEMBERS_DETAIL = {
  accepted_by_provider: 'The email to owners and administrators was accepted by the provider.',
  failed: 'The email to owners and administrators could not be delivered.',
  not_configured: 'No email provider is configured, so owners and administrators were not emailed.',
} as const

const OPERATOR_DETAIL = {
  accepted_by_provider: 'The email to the operator was accepted by the provider.',
  failed: 'The email to the operator could not be delivered.',
  not_configured:
    'No operator address or email provider is configured, so the operator was not emailed.',
} as const

const RESTORE_DETAIL = {
  accepted_by_provider: 'The restore notice to the operator was accepted by the provider.',
  failed: 'The restore notice to the operator could not be delivered.',
  not_configured:
    'No operator address or email provider is configured, so the operator was not told of the restore.',
} as const

function purgeDay(iso: string): string {
  return new Date(iso).toISOString().slice(0, 10)
}

/** A subject is one line; an agency name must not be able to add another. */
function oneLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function membersDocument(
  notice: PendingNotice,
  origin: URL | null,
  environment: string | null,
): EmailDocument {
  const day = purgeDay(notice.purgeAfter)
  const requester = notice.requestedByName
    ? `${notice.requestedByName} has asked`
    : 'An owner has asked'

  const document: EmailDocument = {
    preheader: `${notice.organizationName} will be closed and its data deleted on ${day}.`,
    paragraphs: [
      [`${requester} to close `, { strong: notice.organizationName }, ` on ${PRODUCT_NAME}.`],
      [
        'The agency is now read-only. Its data will be permanently deleted on ',
        { strong: day },
        '. Until then, nothing has been deleted.',
      ],
      [
        'If this was not intended, an owner or an administrator can restore the agency ',
        'from Settings at any time before that date.',
      ],
    ],
    ...(origin
      ? {
          action: {
            label: 'Open Settings to restore',
            url: new URL('/settings', origin).toString(),
          },
        }
      : {}),
    footnotes: [['You are receiving this because you own or administer this agency.']],
  }

  return withEnvironment(document, environment)
}

function operatorDocument(notice: PendingNotice, environment: string | null): EmailDocument {
  const day = purgeDay(notice.purgeAfter)

  /*
   * THE ONLY ACTIONABLE SENTENCE IN THE PRODUCT'S EMAIL, and the reason this
   * function takes an environment at all. On production it is the backstop that
   * gets a real subscription cancelled. Off production the same sentence names a
   * real Stripe dashboard that the test agency does not live in, so following it
   * cancels some real customer's subscription. The banner alone is not enough:
   * an operator who skims to the instruction never reads the banner. So the
   * instruction is REPLACED, not merely prefixed.
   */
  const billing: EmailDocument['paragraphs'][number] =
    environment === null
      ? [
          { strong: 'No action is needed now.' },
          ' If its subscription is still live after that date, cancel it in Stripe so the ',
          'deletion can proceed: the purge refuses to run while a subscription is live.',
        ]
      : [
          { strong: 'Do not touch Stripe for this.' },
          ` This agency exists only in ${environment}. There is no customer subscription to `,
          'cancel, and cancelling anything that looks like a match in the live Stripe ',
          'dashboard would end a real paying customer’s subscription. No billing action ',
          'belongs to this message.',
        ]

  return withEnvironment(
    {
      preheader: `${notice.organizationName} has asked to close; purge on ${day}.`,
      paragraphs: [
        [{ strong: notice.organizationName }, ' has asked to close its account.'],
        [
          'Its data is due to be purged on ',
          { strong: day },
          environment === null
            ? '. The agency has been asked to cancel its own subscription from Manage billing.'
            : '.',
        ],
        billing,
        [`Agency id: ${notice.organizationId}`],
      ],
    },
    environment,
  )
}

/**
 * The restore email. Every sentence is true of what the product does: restoring
 * clears the closure (so the purge no longer applies) and never touches Stripe.
 *
 * It states, in the present tense, that the agency is working. That is true only
 * while the agency is open, so the sender re-reads the agency immediately before
 * delivering and sends nothing if it is no longer open (see sendRestoreNotice).
 */
function restoreOperatorDocument(
  notice: PendingRestoreNotice,
  environment: string | null,
): EmailDocument {
  return withEnvironment(
    {
      preheader: `${notice.organizationName} has withdrawn its closure request.`,
      paragraphs: [
        [{ strong: notice.organizationName }, ' has restored its account.'],
        [
          'The closure has been withdrawn and the agency is working again; its data is no ',
          'longer scheduled for deletion. Disregard any earlier closure notice for this agency.',
        ],
        [
          { strong: 'If its subscription was already cancelled, it has to be restarted.' },
          ' Restoring does not bring billing back by itself, and the product never restarts a ',
          'subscription on its own: this needs a person.',
        ],
        [`Agency id: ${notice.organizationId}`],
      ],
    },
    environment,
  )
}

/**
 * One state for a channel from however many sends it made.
 *
 * NO SENDS IS `not_configured`, NOT `failed`. The members channel sends to
 * whatever addresses closure_notices_pending returned, and an agency whose
 * owners and administrators have no address on file returns none. Nothing was
 * attempted and nothing failed, but `failed` is counted towards the three
 * members attempts, so three drain ticks burned the entire budget on sending
 * zero emails and the notice was then given up on for ever. `not_configured`
 * is the honest state and is deliberately not counted, so the notice goes out
 * as soon as somebody has an address.
 *
 * The operator channel is unaffected: it always aggregates exactly one outcome.
 */
function aggregate(
  outcomes: readonly DeliveryOutcome[],
): 'accepted_by_provider' | 'failed' | 'not_configured' {
  if (outcomes.length === 0) return 'not_configured'
  if (outcomes.some((o) => o.state === 'failed')) return 'failed'
  if (outcomes.some((o) => o.state === 'not_configured')) return 'not_configured'
  return 'accepted_by_provider'
}

async function sendOne(
  to: string,
  subject: string,
  document: EmailDocument,
  config: NoticeConfig,
  send: typeof fetch,
): Promise<DeliveryOutcome> {
  try {
    return await deliverMessage(
      { to, subject, html: renderEmailHtml(document), text: renderEmailText(document) },
      config.transport,
      send,
    )
  } catch {
    // deliverMessage reports its own failures; this is only for an exception it
    // did not anticipate. The error is dropped: it can carry the request.
    return { state: 'failed', detail: 'The email could not be sent.' }
  }
}

async function recordSafely(
  deps: NoticeDeps,
  notice: PendingNotice,
  update: DeliveryUpdate,
): Promise<void> {
  try {
    await deps.record(notice, update)
  } catch {
    // The notice stays pending and is attempted again. Failing to write the
    // outcome must not turn into failing the caller.
  }
}

async function sendMembersNotice(
  deps: NoticeDeps,
  notice: PendingNotice,
  config: NoticeConfig,
  send: typeof fetch,
): Promise<void> {
  const document = membersDocument(notice, config.appOrigin, config.environment)
  const subject = markSubject(
    `${oneLine(notice.organizationName)} has been set to close on ${PRODUCT_NAME}`,
    config.environment,
  )

  const outcomes: DeliveryOutcome[] = []
  for (const to of notice.recipients) {
    outcomes.push(await sendOne(to, subject, document, config, send))
  }

  const state = aggregate(outcomes)
  await recordSafely(deps, notice, { members: state, detail: MEMBERS_DETAIL[state] })
}

async function sendOperatorNotice(
  deps: NoticeDeps,
  notice: PendingNotice,
  config: NoticeConfig,
  send: typeof fetch,
): Promise<boolean> {
  const to = (config.operatorAddress ?? '').trim()
  if (!to) {
    // The one place this gap can be seen: the state column is read by nobody, and
    // a missing address means the operator never learns of the closure. A fixed
    // line, with no address and no agency, so it is safe in any log.
    console.error('account-closure-notice: no operator address configured')
    await recordSafely(deps, notice, {
      operator: 'not_configured',
      detail: OPERATOR_DETAIL.not_configured,
    })
    return false
  }

  const subject = markSubject(
    `Account closure: ${oneLine(notice.organizationName)} is closing`,
    config.environment,
  )
  const outcome = await sendOne(
    to,
    subject,
    operatorDocument(notice, config.environment),
    config,
    send,
  )
  const state = aggregate([outcome])
  if (state === 'failed') {
    // One fixed line per attempt, with no address, agency or provider detail. The
    // operator channel is never given up on, so a closure that is stuck here
    // shows up as a line per drain tick: that is the signal, and it is rare.
    console.error('account-closure-notice: operator email was not accepted')
  }
  await recordSafely(deps, notice, { operator: state, detail: OPERATOR_DETAIL[state] })
  return state === 'accepted_by_provider'
}

type RestoreOutcome = 'delivered' | 'skipped' | 'undelivered'

/**
 * Whether the claim "the agency is working" is still true: the agency is read
 * again, now, and must still owe THIS restore notice and not be closing again.
 * Anything else (closed again, purged, restored a second time, or a read that
 * failed) means the email must not go. A failed read is not treated as "fine":
 * an unverified claim is the thing being avoided.
 */
async function restoreClaimHolds(
  deps: NoticeDeps,
  notice: PendingRestoreNotice,
): Promise<boolean | 'unknown'> {
  try {
    const fresh = await deps.listRestorePending(notice.organizationId)
    const current = fresh.find(
      (n) => n.organizationId === notice.organizationId && n.restoredAt === notice.restoredAt,
    )
    return current !== undefined && !current.closingAgain
  } catch {
    return 'unknown'
  }
}

async function sendRestoreNotice(
  deps: NoticeDeps,
  notice: PendingRestoreNotice,
  config: NoticeConfig,
  send: typeof fetch,
): Promise<RestoreOutcome> {
  const record = async (state: RestoreDeliveryUpdate['state']): Promise<void> => {
    try {
      await deps.recordRestore(notice, { state, detail: RESTORE_DETAIL[state] })
    } catch {
      // The notice stays owed and is attempted again.
    }
  }

  // BEFORE ANYTHING IS SENT OR RECORDED. A skipped notice is neither sent nor
  // failed: it stays owed, so it is offered again, and re-verified, next time.
  // If the agency stays closed it is never sent, and the closure notice of the
  // new closure covers the operator.
  const holds = await restoreClaimHolds(deps, notice)
  if (holds === 'unknown') {
    console.error('account-closure-notice: could not verify a restore notice before sending')
    return 'undelivered'
  }
  if (!holds) return 'skipped'

  const to = (config.operatorAddress ?? '').trim()
  if (!to) {
    // A fixed line, with no address and no agency, so it is safe in any log.
    console.error('account-closure-notice: no operator address configured for a restore notice')
    await record('not_configured')
    return 'undelivered'
  }

  const subject = markSubject(
    `Account closure withdrawn: ${oneLine(notice.organizationName)}`,
    config.environment,
  )
  const outcome = await sendOne(
    to,
    subject,
    restoreOperatorDocument(notice, config.environment),
    config,
    send,
  )
  const state = aggregate([outcome])
  if (state === 'failed') {
    console.error('account-closure-notice: restore email to the operator was not accepted')
  }
  await record(state)
  return state === 'accepted_by_provider' ? 'delivered' : 'undelivered'
}

/**
 * The closure notice as it stands NOW. A closure notice is an instruction
 * ("cancel its subscription if it is still live past the purge date"), and the
 * list it came from can be seconds or, for a long drain, minutes old: the agency
 * may have been restored since, and a restore wipes the closure. Sending the
 * instruction after that, with the retraction already sent, leaves the operator's
 * last word on an open agency being "cancel it", and recording the outcome would
 * write nothing (the closure it names is gone), so nothing would ever flag it.
 *
 * The notice is returned only if the SAME closure is still owed; its recipients
 * and which channels are still owed are the fresh ones. A failed read returns
 * 'unknown': an unverified instruction is not sent.
 */
async function currentClosureNotice(
  deps: NoticeDeps,
  notice: PendingNotice,
): Promise<PendingNotice | undefined | 'unknown'> {
  try {
    const fresh = await deps.listPending(notice.organizationId)
    return fresh.find(
      (n) => n.organizationId === notice.organizationId && n.requestedAt === notice.requestedAt,
    )
  } catch {
    return 'unknown'
  }
}

/**
 * Sends every pending notice and records what each attempt observed.
 *
 * THE ORDER OF THE TWO READS MATTERS. Restore notices are read BEFORE closure
 * notices. A restore clears the closure it withdraws, so a restore that commits
 * between the two reads can only shrink the closure list; it can never leave a
 * stale closure beside its own retraction. A restore after both reads is
 * instruction-then-retraction, which is the order the events happened in. Every
 * notice is then re-verified for its own agency immediately before it is sent,
 * because two drains (the daily one and a client ping) can overlap, and a
 * multi-agency snapshot goes stale while it is worked through.
 *
 * Restore notices are sent first: a restore always precedes any closure that is
 * still owed (a restore clears an unsent closure notice).
 */
export async function sendClosureNotices(
  deps: NoticeDeps,
  config: NoticeConfig,
  send: typeof fetch = fetch,
): Promise<NoticeReport> {
  const restores = await deps.listRestorePending()
  const pending = await deps.listPending()

  let operatorUndelivered = 0

  for (const notice of restores) {
    if ((await sendRestoreNotice(deps, notice, config, send)) === 'undelivered') {
      operatorUndelivered += 1
    }
  }

  for (const listed of pending) {
    const notice = await currentClosureNotice(deps, listed)
    if (notice === 'unknown') {
      console.error('account-closure-notice: could not verify a closure notice before sending')
      if (listed.sendOperator) operatorUndelivered += 1
      continue
    }
    // Gone (restored, purged) or replaced by a newer closure: not ours to send.
    // Nothing is recorded; a newer closure is its own notice on a later read.
    if (!notice) continue

    if (notice.sendOperator && !(await sendOperatorNotice(deps, notice, config, send))) {
      operatorUndelivered += 1
    }
    if (notice.sendMembers) await sendMembersNotice(deps, notice, config, send)
  }

  const organizations = new Set([
    ...pending.map((n) => n.organizationId),
    ...restores.map((n) => n.organizationId),
  ]).size
  return { organizations, operatorUndelivered }
}
