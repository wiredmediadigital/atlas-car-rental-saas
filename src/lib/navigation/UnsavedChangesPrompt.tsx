import { Button, Dialog, DialogContent } from '@/components/ui'

import type { UnsavedChangesGuard } from './useUnsavedChangesGuard'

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
