import { History, Lock } from 'lucide-react'
import { useState } from 'react'

import { Badge, Button, Skeleton } from '@/components/ui'
import { formatDateTime } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'

import type { DepositRequirementChange } from '../api'
import {
  depositRequirementState,
  originalRequirementMinor,
  type DepositRequirementState,
} from '../deposit-requirement'

/**
 * What a rental's deposit requirement is, and how it got there.
 *
 * W2-F01. The panel beside this one says what money has moved. It could not say
 * anything about the REQUIREMENT, because nothing could read the record: an
 * intentionally waived requirement and a rental that never needed a deposit
 * both showed as "no deposit is required", which is the difference between a
 * decision somebody made and a decision nobody made.
 *
 * The two are kept apart on purpose. Nothing here reads a payment, a held
 * balance or a release, and nothing here moves when money does. Waiving a
 * requirement refunds nothing, applies nothing and converts nothing — the
 * record says only what was required and who changed it.
 */

const STATE_LABELS: Record<DepositRequirementState, string> = {
  never_required: 'No deposit required',
  required: 'Deposit required',
  adjusted: 'Requirement adjusted',
  waived: 'Requirement waived',
}

const STATE_TONES = {
  never_required: 'neutral',
  required: 'info',
  adjusted: 'caution',
  waived: 'caution',
} as const

export interface DepositRequirementHistoryProps {
  currency: string
  locale: string
  timeZone: string
  /** The rental's current frozen requirement, in minor units. */
  requiredMinor: number
  history: readonly DepositRequirementChange[]
  isLoading?: boolean
  /** Resolved from the team directory; an unresolved id is never printed raw. */
  actorNames?: ReadonlyMap<string, string>
}

export function DepositRequirementHistory({
  currency,
  locale,
  timeZone,
  requiredMinor,
  history,
  isLoading = false,
  actorNames,
}: DepositRequirementHistoryProps) {
  const [expanded, setExpanded] = useState(false)
  const cash = (minor: number) => formatMoney(minor, currency, { locale })

  if (isLoading) {
    return (
      <div className="space-y-2" aria-busy="true">
        <Skeleton className="h-4 w-48" />
      </div>
    )
  }

  const state = depositRequirementState(requiredMinor, history)
  const original = originalRequirementMinor(requiredMinor, history)

  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={STATE_TONES[state]}>{STATE_LABELS[state]}</Badge>
        <span className="text-ink-subtle text-xs">
          {state === 'never_required'
            ? 'This rental has never required a deposit.'
            : state === 'required'
              ? `${cash(requiredMinor)} required, unchanged since the reservation was confirmed.`
              : `Originally ${cash(original)} · now ${cash(requiredMinor)}`}
        </span>
        {history.length > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto"
            leadingIcon={<History aria-hidden="true" />}
            onClick={() => setExpanded((value) => !value)}
            aria-expanded={expanded}
          >
            {expanded
              ? 'Hide history'
              : `${history.length} ${history.length === 1 ? 'change' : 'changes'}`}
          </Button>
        ) : null}
      </div>

      {state === 'waived' ? (
        <p className="text-ink-muted text-xs">
          A manager waived the requirement. Any deposit already held is unaffected and is still the
          customer&rsquo;s money.
        </p>
      ) : null}

      {expanded && history.length > 0 ? (
        <ol className="divide-line divide-y">
          {history.map((change) => (
            <li key={change.id} className="space-y-1 py-2 first:pt-0">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-ink-subtle">{cash(change.previousMinor)}</span>
                <span aria-hidden="true" className="text-ink-muted text-xs">
                  &rarr;
                </span>
                <span className="text-ink font-medium">{cash(change.requiredMinor)}</span>
                <span className="text-ink-muted text-xs">
                  {change.kind === 'waive' ? 'Waived' : 'Adjusted'}
                </span>
                <span className="text-ink-muted ml-auto text-xs">
                  {change.createdAt
                    ? formatDateTime(new Date(change.createdAt), { locale, timeZone })
                    : 'Date not recorded'}
                </span>
              </div>
              {change.reason ? (
                <p className="text-ink-muted flex items-start gap-1.5 text-xs">
                  <Lock aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
                  <span>
                    <span className="font-medium">Management only:</span> {change.reason}
                  </span>
                </p>
              ) : null}
              <p className="text-ink-subtle text-xs">
                {/*
                  An actor whose account has since been removed keeps the
                  decision: the record is the record, and "a former member of
                  the team" is honest where a raw identifier is only noise.
                */}
                {actorNames?.get(change.actorId) ?? 'A former member of the team'}
              </p>
            </li>
          ))}
        </ol>
      ) : null}

      {expanded && history.length > 0 ? (
        <p className="text-ink-muted text-xs">
          This record cannot be edited or removed. A correction is recorded as a further change.
        </p>
      ) : null}
    </section>
  )
}
