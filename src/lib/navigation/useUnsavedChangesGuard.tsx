import { useEffect } from 'react'
import { useBlocker } from 'react-router-dom'

import { Button, Dialog, DialogContent } from '@/components/ui'

/**
 * E-7: one mechanism for "you have unsaved changes", used everywhere.
 *
 * WHY A SHARED HOOK RATHER THAN A GUARD PER FORM. Settings alone has four
 * places that can hold a draft, and a guard written separately in each is four
 * chances to get the hard parts wrong: forgetting to remove the listener,
 * warning after a successful save, warning when nothing actually changed, or
 * blocking the one navigation that is already safe.
 *
 * WHAT IS AND IS NOT BLOCKED, and the distinction is load-bearing.
 *
 *   * **A hash change is never blocked.** Moving between Settings sections only
 *     changes the hash, and every section stays mounted -- hidden, not
 *     unmounted -- so a half-finished edit survives the trip. Blocking it would
 *     interrupt the one navigation that cannot lose anything, and it would undo
 *     the behaviour E-6 deliberately built. The rail already marks the sections
 *     holding a draft, which is the right amount of attention for a move that
 *     costs nothing.
 *
 *   * **A path change is blocked**, because leaving `/settings` unmounts the
 *     page and the draft with it. That covers the sidebar, any in-app link, and
 *     the browser's own back and forward buttons -- all three arrive here as
 *     the same router transition.
 *
 *   * **A refresh or a tab closing** is handled by `beforeunload`, which is the
 *     only hook the browser gives for it. The browser shows its own wording,
 *     not ours; that is not something a page gets to choose.
 *
 * WHEN NOTHING IS DIRTY, nothing is registered: no listener, no blocker, no
 * dialog. A save that succeeds clears the flag, and the next navigation goes
 * straight through -- which is the behaviour the directive asks for and the one
 * people actually notice when it is missing.
 */
export interface UnsavedChangesGuard {
  /** True while a navigation is waiting on an answer. */
  isPrompting: boolean
  /** Leave anyway, losing the draft. */
  discard: () => void
  /** Stay where you are. */
  stay: () => void
}

export function useUnsavedChangesGuard(hasUnsavedChanges: boolean): UnsavedChangesGuard {
  useEffect(() => {
    if (!hasUnsavedChanges) return
    const warn = (event: BeforeUnloadEvent) => {
      // Both lines are required: the modern browsers read preventDefault, the
      // older ones read returnValue, and neither shows our text.
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [hasUnsavedChanges])

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      hasUnsavedChanges && currentLocation.pathname !== nextLocation.pathname,
  )

  /*
   * A draft that gets saved while the question is on screen stops being a
   * reason to stay. Letting the navigation through is what somebody who just
   * hit Save in another tab would expect, and leaving the dialog up would be
   * asking about work that no longer exists.
   */
  useEffect(() => {
    if (blocker.state === 'blocked' && !hasUnsavedChanges) blocker.proceed()
  }, [blocker, hasUnsavedChanges])

  return {
    isPrompting: blocker.state === 'blocked',
    discard: () => blocker.proceed?.(),
    stay: () => blocker.reset?.(),
  }
}

export interface UnsavedChangesPromptProps {
  guard: UnsavedChangesGuard
  /** What is unsaved, in the agency's own words. */
  description?: string
}

/**
 * The question itself. Separate from the hook so a page can place it where its
 * other dialogs live, and so the hook stays testable without a DOM.
 */
export function UnsavedChangesPrompt({ guard, description }: UnsavedChangesPromptProps) {
  return (
    <Dialog open={guard.isPrompting} onOpenChange={(open) => !open && guard.stay()}>
      <DialogContent
        title="You have unsaved changes"
        description={description ?? 'Leaving this page now will discard them.'}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={guard.stay}>
              Stay and keep editing
            </Button>
            <Button variant="danger" onClick={guard.discard}>
              Leave and discard
            </Button>
          </>
        }
      >
        <p className="text-ink-muted text-sm">
          Nothing has been saved yet. Staying keeps everything exactly as you left it.
        </p>
      </DialogContent>
    </Dialog>
  )
}
