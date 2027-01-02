import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'

import { Dialog, DialogContent, DialogTrigger } from './Dialog'

/**
 * Where the keyboard goes when a dialog closes.
 *
 * RD-UAT-008 §8, owner UAT 2027-01-01. Radix restores focus to its own
 * `DialogTrigger` and calls `preventDefault()` on the way, which disables the
 * focus scope's own fallback. Almost every dialog in this product is opened
 * from a control that is not a `DialogTrigger` — a row action, a card button,
 * a menu item — with `open` held in the page's state. For those there was no
 * trigger to restore to and no fallback left, so focus landed on `<body>`.
 *
 * Both shapes are exercised here because the fix must not break the one that
 * already worked.
 */

function Controlled() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open it
      </button>
      <button type="button">Something else</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="A question">
          <p>Body</p>
        </DialogContent>
      </Dialog>
    </>
  )
}

function WithTrigger() {
  return (
    <Dialog>
      <DialogTrigger>Open it</DialogTrigger>
      <DialogContent title="A question">
        <p>Body</p>
      </DialogContent>
    </Dialog>
  )
}

describe('closing a dialog returns the keyboard where it came from', () => {
  it('returns focus to a plain button that opened it', async () => {
    const user = userEvent.setup()
    render(<Controlled />)

    const opener = screen.getByRole('button', { name: 'Open it' })
    await user.tab()
    expect(document.activeElement).toBe(opener)

    await user.keyboard('{Enter}')
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(opener))
  })

  it('does not leave focus on the document body', async () => {
    const user = userEvent.setup()
    render(<Controlled />)

    await user.click(screen.getByRole('button', { name: 'Open it' }))
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).not.toBe(document.body)
  })

  it('still returns focus to a real DialogTrigger', async () => {
    const user = userEvent.setup()
    render(<WithTrigger />)

    const trigger = screen.getByRole('button', { name: 'Open it' })
    await user.tab()
    await user.keyboard('{Enter}')
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')

    await waitFor(() => expect(document.activeElement).toBe(trigger))
  })

  it('moves focus into the dialog while it is open, and keeps it there', async () => {
    const user = userEvent.setup()
    render(<Controlled />)

    await user.click(screen.getByRole('button', { name: 'Open it' }))
    const dialog = await screen.findByRole('dialog')

    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))

    // Tabbing round the dialog never reaches the page behind it.
    for (let step = 0; step < 6; step += 1) {
      await user.tab()
      expect(dialog.contains(document.activeElement)).toBe(true)
    }
  })
})
