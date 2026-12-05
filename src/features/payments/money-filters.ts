import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'

/**
 * The money screen's filters, kept in the address bar.
 *
 * WHY THE URL AND NOT COMPONENT STATE. "Everything still to assign" and
 * "what the Ortega booking owes" are views somebody sends to a colleague, and
 * a screen whose filters live only in React state answers that with a link to
 * the default list. It is also what lets a summary card do its job: moving to
 * a tab with a filter already applied is a navigation, not a message passed
 * between two components that never meet.
 *
 * NOTHING IDENTIFYING GOES IN. A search term is a name or a reference the
 * person typed, which is already on the screen; document numbers and
 * identifiers are not put here, because a URL is pasted into chat windows and
 * written into server logs.
 *
 * CHANGING A FILTER CLEARS THE PAGE. A narrower list has fewer pages, and
 * staying on page seven of a result that now has two is how a filter comes to
 * look like it found nothing.
 */

export const MONEY_TAB_PARAM = 'tab'

export type MoneyFilterPatch = Readonly<Record<string, string | null>>

export interface MoneyFilters {
  readonly params: URLSearchParams
  readonly page: number
  /** Sets or clears filter values together, and returns to the first page. */
  readonly setFilters: (patch: MoneyFilterPatch) => void
  readonly setPage: (page: number) => void
}

export function useMoneyFilters(): MoneyFilters {
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number(params.get('page') ?? '1') || 1)

  const setFilters = useCallback(
    (patch: MoneyFilterPatch) => {
      setParams(
        (current) => {
          const next = new URLSearchParams(current)
          for (const [key, value] of Object.entries(patch)) {
            if (value === null) next.delete(key)
            else next.set(key, value)
          }
          next.delete('page')
          return next
        },
        { replace: true },
      )
    },
    [setParams],
  )

  const setPage = useCallback(
    (next: number) => {
      setParams(
        (current) => {
          const updated = new URLSearchParams(current)
          if (next <= 1) updated.delete('page')
          else updated.set('page', String(next))
          return updated
        },
        { replace: true },
      )
    },
    [setParams],
  )

  return { params, page, setFilters, setPage }
}

/** Keeps a value the person could have typed into the URL inside its enum. */
export function readEnum<T extends string>(
  value: string | null,
  allowed: readonly T[],
  fallback: T,
): T {
  return allowed.includes(value as T) ? (value as T) : fallback
}
