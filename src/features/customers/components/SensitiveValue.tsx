import { Check, Copy, Eye, EyeOff, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'

import { cn } from '@/lib/utils/cn'

export interface SensitiveValueProps {
  /** What is shown without asking. Computed by the database, not here. */
  masked: string | null | undefined
  /**
   * Fetches the whole value, once, because somebody asked. Returning a
   * promise rather than a string is the point: the full identifier is NOT in
   * the page until this resolves, and the call that fetches it is the call
   * that records who asked.
   *
   * Omitted when the person may not reveal at all.
   */
  onReveal?: () => Promise<string>
  className?: string
  label?: string
}

/**
 * A document number, masked by default.
 *
 * The reasoning is operational rather than ceremonial. A passport number is
 * evidence checked once at the counter, not a display field; leaving it
 * visible on every profile puts it in screenshots, over shoulders and in
 * support tickets for no gain. So the tail is shown — enough to match the
 * document in someone's hand — and the whole value is a deliberate action.
 *
 * WHAT CHANGED, AND WHY IT MATTERS. This component used to be handed the
 * whole number and mask it in the browser. That is a curtain, not a control:
 * the number was in the payload of every customer's Documents tab whether
 * anybody looked or not, and a reveal left no trace. Now the component is
 * handed only the masked form, and the full value arrives from a server call
 * that checks membership and records the request.
 *
 * Revealing hides itself again after a short while, because the common case
 * is a glance during a handover, not sustained reading. The re-masking is a
 * courtesy that survives unchanged; it was never the control.
 */
export function SensitiveValue({
  masked,
  onReveal,
  className,
  label = 'document number',
}: SensitiveValueProps) {
  const [revealed, setRevealed] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [justCopied, setJustCopied] = useState(false)

  // Never leave a full identifier on screen indefinitely. Dropping it from
  // state rather than hiding it means a second look is a second request, and
  // a second record of one.
  useEffect(() => {
    if (revealed === null) return
    const timer = setTimeout(() => setRevealed(null), 20_000)
    return () => clearTimeout(timer)
  }, [revealed])

  useEffect(() => {
    if (!justCopied) return
    const timer = setTimeout(() => setJustCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [justCopied])

  if (!masked) {
    return <span className={cn('text-ink-subtle', className)}>—</span>
  }

  const fetchValue = async (): Promise<string | null> => {
    if (revealed !== null) return revealed
    if (!onReveal) return null
    setIsLoading(true)
    setFailed(false)
    try {
      const value = await onReveal()
      setRevealed(value)
      return value
    } catch {
      setFailed(true)
      return null
    } finally {
      setIsLoading(false)
    }
  }

  const toggle = () => {
    if (revealed !== null) {
      setRevealed(null)
      return
    }
    void fetchValue()
  }

  // Copying IS revealing: the number ends up somewhere this page cannot see,
  // so it goes through the same call and leaves the same record.
  const copy = () => {
    void fetchValue().then((value) => {
      if (value === null) return
      void navigator.clipboard
        ?.writeText(value)
        .then(() => setJustCopied(true))
        .catch(() => setJustCopied(false))
    })
  }

  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      <span className="identifier text-ink" data-revealed={revealed !== null || undefined}>
        {revealed ?? masked}
      </span>

      {onReveal ? (
        <>
          <button
            type="button"
            onClick={toggle}
            disabled={isLoading}
            className="text-ink-subtle hover:bg-surface-inset hover:text-ink rounded p-1 transition-colors disabled:opacity-50"
            aria-label={revealed !== null ? `Hide the full ${label}` : `Show the full ${label}`}
          >
            {isLoading ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : revealed !== null ? (
              <EyeOff className="size-3.5" aria-hidden="true" />
            ) : (
              <Eye className="size-3.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={copy}
            disabled={isLoading}
            className="text-ink-subtle hover:bg-surface-inset hover:text-ink rounded p-1 transition-colors disabled:opacity-50"
            aria-label={`Copy the ${label}`}
          >
            {justCopied ? (
              <Check className="text-positive-600 size-3.5" aria-hidden="true" />
            ) : (
              <Copy className="size-3.5" aria-hidden="true" />
            )}
          </button>

          {failed ? (
            <span className="text-critical-700 text-[0.75rem]">Could not be read</span>
          ) : null}

          {/* Announced without putting the value itself into a live region. */}
          <span role="status" className="sr-only">
            {justCopied ? `${label} copied` : ''}
          </span>
        </>
      ) : null}
    </span>
  )
}
