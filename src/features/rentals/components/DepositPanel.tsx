import { Banknote, HandCoins, PencilLine, ShieldCheck, Undo2 } from 'lucide-react'

import { Alert, Badge, Button, Card, CardBody, CardHeader } from '@/components/ui'
import { formatDateTime } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'
import { cn } from '@/lib/utils/cn'
import type { DepositRelease } from '@/types/database'

import {
  availableActions,
  depositStatus,
  fundingPosition,
  heldAfterRequirementDrop,
  heldAfterRequirementDropMessage,
  refundBlockedReason,
  releaseProgress,
  type DepositPosition,
} from '../deposits'
import type { DepositRequirementChange } from '../api'
import { DepositRequirementHistory } from './DepositRequirementHistory'

export interface DepositPanelProps {
  currency: string
  locale: string
  /** The agency's time zone, so a history reads in the hours it happened in. */
  timeZone: string
  position: DepositPosition
  releases: readonly DepositRelease[]
  isLoading?: boolean
  /**
   * Whether the signed-in user may move deposit money. Collection is open to
   * staff; applying, authorizing and refunding ask for manager. The database
   * enforces all of it -- this only decides what to show, and an action that
   * would certainly be refused is worse than no button at all.
   */
  canManageDeposits?: boolean
  /** True when the rental has a charge that deposit money could settle. */
  hasOutstandingCharges?: boolean
  /**
   * Whether the rental is finished, so the funding line can stop reading a
   * returned deposit as a shortfall -- section 7.3. Defaults to false, which
   * keeps every existing caller and every live rental exactly as it was.
   */
  isConcluded?: boolean
  /**
   * Who did what, by user id. The authorization rows carry ids, and an id is
   * not information to a person reading a history, so the page resolves them
   * from the team directory. Anything unresolved is left out rather than
   * printed raw.
   */
  actorNames?: ReadonlyMap<string, string>
  onCollect?: () => void
  onApply?: () => void
  onAuthorizeRelease?: () => void
  onRecordRefund?: () => void
  onCancelRelease?: (releaseId: string) => void
  /** Manager action available only while the rental is a reservation. */
  onAdjustRequirement?: () => void
  /**
   * W2-F01. The recorded adjustments and waivers of the frozen requirement,
   * oldest first. Requirement state and money movement are separate questions,
   * so this never feeds a figure below -- it only says what was required, and
   * by whom.
   */
  requirementHistory?: readonly DepositRequirementChange[]
  isRequirementHistoryLoading?: boolean
}

interface Figure {
  label: string
  value: number
  hint: string
  emphasis?: boolean
}

/**
 * The deposit, told as five different kinds of money rather than one balance.
 *
 * Conflating any two of these is a real error, and the agency pays for it:
 *
 *   Collected   external money in. It never falls, which is why "still to
 *               collect" is measured against it rather than against what is
 *               held. The old interface measured against held and so asked the
 *               desk to re-collect deposits it had deliberately spent.
 *   Applied     held money used to settle a charge. An INTERNAL transfer — no
 *               cash moved and the customer was not refunded.
 *   Refunded    external money out, back to the customer. Only this.
 *   Held        what the agency is still holding.
 *   Authorized  approved to return but not yet paid. Still held, still the
 *               agency's responsibility, and already committed — so it cannot
 *               be applied to a charge as well.
 *
 * Every figure is read from app.rental_deposit_position. Nothing is recomputed
 * here: a second, independently derived balance is how a screen ends up
 * telling a customer one number and the books another.
 */
export function DepositPanel({
  currency,
  locale,
  timeZone,
  position,
  releases,
  isLoading = false,
  canManageDeposits = false,
  hasOutstandingCharges = false,
  isConcluded = false,
  actorNames,
  onCollect,
  onApply,
  onAuthorizeRelease,
  onRecordRefund,
  onCancelRelease,
  onAdjustRequirement,
  requirementHistory = [],
  isRequirementHistoryLoading = false,
}: DepositPanelProps) {
  const cash = (minor: number) => formatMoney(minor, currency, { locale })
  const moment = (iso: string) => formatDateTime(new Date(iso), { locale, timeZone })
  const openReleases = releases.filter(
    (release) => release.settled_at === null && release.cancelled_at === null,
  )

  /*
   * An authorization is payable only while the deposit still holds the money
   * it promises. Once it does not -- which is the state RNT-2026-00008 was
   * left in -- offering to pay it leads to a dialog that can only be refused.
   */
  const payableReleases = openReleases.filter(
    // Outstanding, not approved: RC-UAT-008 lets an authorization be drawn in
    // parts, so what has to be covered is what it has left.
    (release) =>
      Number(release.amount_minor) - Number(release.settled_minor) <= position.held_minor,
  )

  const actions = availableActions(position, {
    isManager: canManageDeposits,
    hasOutstandingCharges,
    hasPayableRelease: payableReleases.length > 0,
  })

  /*
   * RC-UAT-008. Record refund is now offered only against an authorization
   * that can be paid, and where it is not offered it says why rather than
   * disappearing. A control that vanishes teaches nobody the sequence.
   */
  const refundBlocked = refundBlockedReason(position, {
    isManager: canManageDeposits,
    hasOpenRelease: openReleases.length > 0,
    hasPayableRelease: payableReleases.length > 0,
  })

  const status = depositStatus(position, { isConcluded })
  const funding = fundingPosition(position, { isConcluded })

  /*
   * RC-UAT-009. A waived or reduced requirement does not dispose of money
   * already taken, and the owner was left holding $500 against a $0
   * requirement with nothing on screen joining those two facts.
   */
  const droppedRequirement = heldAfterRequirementDrop(position, requirementHistory)

  /*
   * Collection is offered whenever anything is still to collect, and also on a
   * rental with no agreed deposit -- taking one that was not agreed up front is
   * a legitimate thing a desk does, and the instruction is explicit that a
   * further collection must not be forbidden.
   */
  const collectButton =
    onCollect && actions.canCollect ? (
      <Button variant="secondary" size="sm" leadingIcon={<ShieldCheck />} onClick={onCollect}>
        {position.outstanding_minor > 0
          ? `Collect ${cash(position.outstanding_minor)}`
          : 'Collect deposit'}
      </Button>
    ) : null

  if (position.required_minor === 0 && position.collected_minor === 0) {
    return (
      <Card>
        <CardHeader
          title="Security deposit"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {onAdjustRequirement ? (
                <Button
                  variant="secondary"
                  size="sm"
                  leadingIcon={<PencilLine />}
                  onClick={onAdjustRequirement}
                >
                  Set requirement
                </Button>
              ) : null}
              {collectButton}
            </div>
          }
        />
        <CardBody className="space-y-3">
          <DepositRequirementHistory
            currency={currency}
            locale={locale}
            timeZone={timeZone}
            requiredMinor={position.required_minor}
            history={requirementHistory}
            isLoading={isRequirementHistoryLoading}
            {...(actorNames ? { actorNames } : {})}
          />
          <p className="text-ink-subtle text-[0.875rem]">
            No deposit money has been taken on this rental.
          </p>
        </CardBody>
      </Card>
    )
  }

  const figures: Figure[] = [
    {
      label: 'Required',
      value: position.required_minor,
      hint: 'The requirement now in force',
    },
    {
      label: 'Collected in total',
      value: position.collected_minor,
      hint: 'Every collection on this rental',
    },
    {
      label: 'Applied to charges',
      value: position.applied_minor,
      hint: 'Used to settle charges, not refunded',
    },
    {
      label: 'Refunded in total',
      value: position.refunded_minor,
      hint: 'Every refund returned to the customer',
    },
    {
      label: 'Held',
      value: position.held_minor,
      hint: 'Still the customer’s money',
      emphasis: true,
    },
  ]

  if (position.outstanding_minor > 0) {
    figures.push({
      label: 'Still to collect',
      value: position.outstanding_minor,
      hint: 'Required, never collected',
    })
  }

  if (position.release_pending_minor > 0) {
    figures.push({
      label: 'Authorized to return',
      value: position.release_pending_minor,
      hint: 'Approved but not yet paid',
    })
  }

  return (
    <Card>
      <CardHeader
        title="Security deposit"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={status.tone}>{status.label}</Badge>
            {onAdjustRequirement ? (
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<PencilLine />}
                onClick={onAdjustRequirement}
              >
                Change requirement
              </Button>
            ) : null}
            {collectButton}
            {onApply && actions.canApply ? (
              <Button variant="secondary" size="sm" leadingIcon={<HandCoins />} onClick={onApply}>
                Apply to a charge
              </Button>
            ) : null}
            {onAuthorizeRelease && actions.canAuthorizeRelease ? (
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<Banknote />}
                onClick={onAuthorizeRelease}
              >
                Authorize return
              </Button>
            ) : null}
            {onRecordRefund && actions.canRefund ? (
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<Undo2 />}
                onClick={onRecordRefund}
              >
                Record refund
              </Button>
            ) : null}
            {onRecordRefund && !actions.canRefund && refundBlocked ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  leadingIcon={<Undo2 />}
                  disabled
                  title={refundBlocked}
                  aria-describedby="deposit-refund-blocked"
                >
                  Record refund
                </Button>
                <span id="deposit-refund-blocked" className="sr-only">
                  {refundBlocked}
                </span>
              </>
            ) : null}
          </div>
        }
      />
      <CardBody className="space-y-4">
        {droppedRequirement ? (
          <Alert
            tone="caution"
            title="Funds are still held"
            {...(onAuthorizeRelease && actions.canAuthorizeRelease
              ? {
                  actions: (
                    <Button
                      variant="secondary"
                      size="sm"
                      leadingIcon={<Banknote />}
                      onClick={onAuthorizeRelease}
                    >
                      Authorize return
                    </Button>
                  ),
                }
              : {})}
          >
            {heldAfterRequirementDropMessage(droppedRequirement, cash)}
          </Alert>
        ) : null}

        <DepositRequirementHistory
          currency={currency}
          locale={locale}
          timeZone={timeZone}
          requiredMinor={position.required_minor}
          history={requirementHistory}
          isLoading={isRequirementHistoryLoading}
          {...(actorNames ? { actorNames } : {})}
        />

        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          {figures.map((figure) => (
            <div key={figure.label} className="min-w-0">
              <dt className="text-ink-subtle text-[0.75rem]">{figure.label}</dt>
              <dd
                data-numeric=""
                className={cn(
                  'truncate text-[0.9375rem]',
                  figure.emphasis ? 'font-semibold' : undefined,
                )}
              >
                {isLoading ? '—' : cash(figure.value)}
              </dd>
              <p className="text-ink-subtle text-[0.6875rem]">{figure.hint}</p>
            </div>
          ))}
        </dl>

        {/*
          RC-UAT-009. The requirement in force against the money held right
          now, said plainly. The cumulative totals above answer a different
          question and must not be read as this one: a deposit refunded in full
          and then collected again is funded, however long its history is.
        */}
        {isLoading ? null : funding.state === 'short' ? (
          <p className="text-ink-subtle text-[0.75rem]">
            <strong>Short by {cash(funding.shortfallMinor)}</strong> — {cash(funding.heldMinor)}{' '}
            held against {cash(funding.requiredMinor)} required.
          </p>
        ) : funding.state === 'funded' ? (
          <p className="text-ink-subtle text-[0.75rem]">
            <strong>Fully funded</strong> — {cash(funding.heldMinor)} held against{' '}
            {cash(funding.requiredMinor)} required.
          </p>
        ) : /*
         * Section 7.3. A finished rental whose deposit was returned used to
         * read "Short by $200.00", which is arithmetically true and reads as
         * an instruction to collect money nobody owes. The agreed
         * requirement is still shown -- it is part of the contract -- but it
         * is reported as history rather than as a deficit.
         */
        funding.state === 'concluded_returned' ? (
          <p className="text-ink-subtle text-[0.75rem]">
            <strong>Deposit returned</strong> — {cash(funding.requiredMinor)} was agreed on this
            contract and nothing is held now. Nothing further is to be collected.
          </p>
        ) : funding.state === 'concluded_holding' ? (
          /*
           * RD-UAT-010, owner UAT 2027-01-01. The instruction to authorize a
           * return was printed whether or not a return had already been
           * authorized, so an owner who had just approved $80 of a $200
           * deposit was told again to authorize it. Where an authorization is
           * already standing, this names what is NOT yet authorized and leaves
           * the authorization itself to the sentence below, which already
           * reports it.
           */
          position.release_pending_minor > 0 ? (
            <p className="text-ink-subtle text-[0.75rem]">
              <strong>{cash(funding.heldMinor)} still held</strong> on a finished rental, against{' '}
              {cash(funding.requiredMinor)} agreed.{' '}
              {position.available_minor > 0 ? (
                <>
                  {cash(position.available_minor)} of it is not yet authorized to return; authorize
                  it when appropriate.
                </>
              ) : (
                <>All of it is already authorized to return.</>
              )}
            </p>
          ) : (
            <p className="text-ink-subtle text-[0.75rem]">
              <strong>{cash(funding.heldMinor)} still held</strong> on a finished rental, against{' '}
              {cash(funding.requiredMinor)} agreed. Authorize its return when appropriate.
            </p>
          )
        ) : funding.state === 'concluded_unfunded' ? (
          <p className="text-ink-subtle text-[0.75rem]">
            <strong>No deposit was taken</strong> on this finished rental, against{' '}
            {cash(funding.requiredMinor)} agreed.
          </p>
        ) : position.held_minor > 0 ? (
          <p className="text-ink-subtle text-[0.75rem]">
            <strong>No deposit is required on this rental</strong>, and {cash(position.held_minor)}{' '}
            of the customer&rsquo;s money is still held.
          </p>
        ) : null}

        {position.release_pending_minor > 0 ? (
          <p className="text-ink-subtle mt-4 text-[0.75rem]">
            {cash(position.release_pending_minor)} has been authorized to return but{' '}
            <strong>has not been paid yet</strong>. It is still held, and it cannot be applied to a
            charge while that authorization stands. {cash(position.available_minor)} is available to
            use.
          </p>
        ) : null}

        {position.applied_minor > 0 ? (
          <p className="text-ink-subtle mt-2 text-[0.75rem]">
            {cash(position.applied_minor)} of the deposit was used to settle charges on this rental.
            That is not a refund — the customer did not get that money back.
          </p>
        ) : null}

        {/*
          Every authorization, not only the open ones. A cancelled or a paid
          authorization is part of what happened to the customer's money, and
          hiding it leaves the history unable to explain itself.
        */}
        {releases.length > 0 ? (
          <div className="border-edge mt-4 border-t pt-3">
            <h4 className="text-ink-subtle mb-2 text-[0.75rem]">Authorized returns</h4>
            <ul className="space-y-2">
              {releases.map((release) => {
                /*
                 * RC-UAT-010. The state, the remainder and whether that
                 * remainder is fundable all come from one helper now. They
                 * used to be three inline expressions, and the one testing
                 * fundability read the original approval rather than what was
                 * left of it, so a partly drawn authorization accused itself
                 * of being unpayable while the rest of the panel read
                 * correctly.
                 */
                const progress = releaseProgress(release, position.held_minor)
                const isOpen = progress.isOpen
                const note = release.cancelled_at !== null ? release.cancel_reason : release.reason

                /*
                 * Authorizing is one event and ending it is another, and the
                 * history shows both rather than collapsing them into the
                 * latest. Who cancelled is recorded; who paid is on the
                 * payment, so a paid row reports only when.
                 */
                const authorizedBy = release.authorized_by
                  ? actorNames?.get(release.authorized_by)
                  : undefined
                const cancelledBy = release.cancelled_by
                  ? actorNames?.get(release.cancelled_by)
                  : undefined
                const ended = release.settled_at ?? release.cancelled_at

                return (
                  <li key={release.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="min-w-0 flex-1 text-[0.8125rem]">
                      <span data-numeric="" className="font-medium">
                        {cash(release.amount_minor)}
                      </span>{' '}
                      authorized to return
                      {note ? <span className="text-ink-subtle"> — {note}</span> : null}
                      <span className="text-ink-subtle block text-[0.6875rem]">
                        Authorized {moment(release.authorized_at)}
                        {authorizedBy ? ` by ${authorizedBy}` : ''}
                        {ended
                          ? ` · ${release.settled_at !== null ? 'paid' : 'cancelled'} ${moment(ended)}${
                              release.cancelled_at !== null && cancelledBy
                                ? ` by ${cancelledBy}`
                                : ''
                            }`
                          : ''}
                      </span>
                      {progress.isPartiallySettled ? (
                        <span className="text-ink-subtle block text-[0.6875rem]">
                          Originally authorized {cash(progress.authorizedMinor)} · refunded against
                          this authorization {cash(progress.settledMinor)} · remaining authorized{' '}
                          <span data-numeric="" className="font-medium">
                            {cash(progress.outstandingMinor)}
                          </span>
                        </span>
                      ) : null}
                      {progress.isUnfunded ? (
                        <span className="text-ink-subtle block text-[0.6875rem]">
                          The deposit holds {cash(position.held_minor)}, less than the{' '}
                          {cash(progress.outstandingMinor)} still authorized, so this authorization
                          cannot be paid in full. Cancel it, or collect the deposit again first.
                        </span>
                      ) : null}
                    </span>
                    <span className="flex items-center gap-2">
                      <Badge tone={progress.tone}>{progress.label}</Badge>
                      {isOpen && onCancelRelease && canManageDeposits ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => onCancelRelease(release.id)}
                        >
                          Cancel
                        </Button>
                      ) : null}
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
        ) : null}
      </CardBody>
    </Card>
  )
}
