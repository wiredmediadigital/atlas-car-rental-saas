import { allowanceState, allowanceSummary, percentUsed, type Allowance } from '../usage'

import { cn } from '@/lib/utils/cn'

/**
 * One allowance, as a number and a bar.
 *
 * THE BAR IS DECORATION; THE SENTENCE IS THE FACT. Everything the bar conveys
 * is also written out beside it, because a bar cannot say "3 over your
 * allowance", and because a fill percentage is not reachable by a screen
 * reader, a colour-blind reader or anyone printing the page. The progress
 * element therefore carries the same sentence as its accessible text rather
 * than a bare number.
 *
 * NO BAR IS DRAWN FOR A LIMIT THAT DOES NOT EXIST. An unlimited allowance and
 * an unread one are not "0% used": a bar at zero on an agency with fourteen
 * vehicles is a lie that looks like a fact, so those two states show the count
 * and no bar at all.
 */

export interface AllowanceMeterProps {
  label: string
  allowance: Allowance
  /** Singular and plural of what is being counted. */
  noun: string
  plural: string
  /** A fact about where the ceiling came from, when it is not the plan's. */
  note?: string | null
}

const BAR_TONE: Record<'within' | 'at_limit' | 'over', string> = {
  within: 'bg-brand-500',
  at_limit: 'bg-caution-600',
  over: 'bg-critical-600',
}

export function AllowanceMeter({ label, allowance, noun, plural, note }: AllowanceMeterProps) {
  const state = allowanceState(allowance)
  const summary = allowanceSummary(allowance, noun, plural)
  const hasBar = state === 'within' || state === 'at_limit' || state === 'over'
  const percent = percentUsed(allowance)

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p className="text-[0.8125rem] font-medium">{label}</p>
        <p data-numeric="" className="text-ink text-[0.8125rem] tabular-nums">
          {allowance.used}
          {state === 'within' || state === 'at_limit' || state === 'over' ? (
            <span className="text-ink-subtle"> / {allowance.limit}</span>
          ) : null}
        </p>
      </div>

      {hasBar ? (
        <div
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={allowance.limit ?? 0}
          aria-valuenow={allowance.used}
          aria-valuetext={summary}
          className="bg-surface-inset mt-2 h-1.5 w-full overflow-hidden rounded-full"
        >
          <div
            className={cn('h-full rounded-full transition-[width]', BAR_TONE[state])}
            style={{ width: `${percent}%` }}
          />
        </div>
      ) : null}

      <p className="text-ink-muted mt-1.5 text-[0.75rem] leading-4">{summary}</p>
      {note ? <p className="text-ink-subtle mt-0.5 text-[0.75rem] leading-4">{note}</p> : null}
    </div>
  )
}
