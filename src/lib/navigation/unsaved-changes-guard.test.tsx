/**
 * E-7: the unsaved-change guard, and the one navigation it must leave alone.
 *
 * The valuable assertions here are the negatives. A guard that warns too often
 * gets dismissed by reflex and then does not protect anything, so these check
 * that a clean form never warns, that a successful save stops the warning, and
 * above all that moving between Settings sections -- a hash change, with every
 * section still mounted -- is not interrupted. That last one is the behaviour
 * E-6 deliberately built, and the easiest thing for this feature to break.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect, useState } from 'react'
import { Link, Outlet, RouterProvider, createMemoryRouter, useLocation } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import { UnsavedChangesPrompt } from '@/lib/navigation/UnsavedChangesPrompt'
import { useUnsavedChangesGuard } from '@/lib/navigation/useUnsavedChangesGuard'

function Editor({ startDirty = false }: { startDirty?: boolean }) {
  const [dirty, setDirty] = useState(startDirty)
  const location = useLocation()
  const guard = useUnsavedChangesGuard(dirty)
  return (
    <div>
      <UnsavedChangesPrompt guard={guard} />
      <p>hash:{location.hash || '(none)'}</p>
      <button onClick={() => setDirty(true)}>Edit something</button>
      <button onClick={() => setDirty(false)}>Save</button>
      <Link to="#taxes">Taxes section</Link>
      <Link to="/elsewhere">Go elsewhere</Link>
    </div>
  )
}

function Elsewhere() {
  return <p>Somewhere else entirely</p>
}

function renderApp(startDirty = false) {
  const router = createMemoryRouter(
    [
      {
        element: <Outlet />,
        children: [
          { path: '/settings', element: <Editor startDirty={startDirty} /> },
          { path: '/elsewhere', element: <Elsewhere /> },
        ],
      },
    ],
    { initialEntries: ['/settings'] },
  )
  render(<RouterProvider router={router} />)
  return router
}

describe('leaving the page', () => {
  it('lets a clean form go without asking anything', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.click(screen.getByText('Go elsewhere'))
    expect(await screen.findByText('Somewhere else entirely')).toBeInTheDocument()
    expect(screen.queryByText('You have unsaved changes')).not.toBeInTheDocument()
  })

  it('asks before discarding a draft, and staying leaves the page exactly as it was', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.click(screen.getByText('Edit something'))
    await user.click(screen.getByText('Go elsewhere'))

    expect(await screen.findByText('You have unsaved changes')).toBeInTheDocument()
    expect(screen.queryByText('Somewhere else entirely')).not.toBeInTheDocument()

    await user.click(screen.getByText('Stay and keep editing'))
    await waitFor(() =>
      expect(screen.queryByText('You have unsaved changes')).not.toBeInTheDocument(),
    )
    expect(screen.getByText('Edit something')).toBeInTheDocument()
  })

  it('goes through when the answer is to discard', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.click(screen.getByText('Edit something'))
    await user.click(screen.getByText('Go elsewhere'))
    await user.click(await screen.findByText('Leave and discard'))
    expect(await screen.findByText('Somewhere else entirely')).toBeInTheDocument()
  })

  it('stops asking once the draft has been saved', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.click(screen.getByText('Edit something'))
    await user.click(screen.getByText('Save'))
    await user.click(screen.getByText('Go elsewhere'))
    expect(await screen.findByText('Somewhere else entirely')).toBeInTheDocument()
  })

  it('releases a navigation that was blocked when the draft is saved behind the dialog', async () => {
    // The prompt is modal, so the form behind it cannot be clicked -- which is
    // the point of a modal. This is the case where the save completes from
    // somewhere else: a request that was already in flight, or another tab. The
    // flag is therefore driven from outside the page rather than through it.
    const user = userEvent.setup()
    let setDirtyFromOutside: (value: boolean) => void = () => {}

    function Controlled() {
      const [dirty, setDirty] = useState(true)
      useEffect(() => {
        setDirtyFromOutside = setDirty
      }, [])
      const guard = useUnsavedChangesGuard(dirty)
      return (
        <div>
          <UnsavedChangesPrompt guard={guard} />
          <Link to="/elsewhere">Go elsewhere</Link>
        </div>
      )
    }

    const router = createMemoryRouter(
      [
        {
          element: <Outlet />,
          children: [
            { path: '/settings', element: <Controlled /> },
            { path: '/elsewhere', element: <Elsewhere /> },
          ],
        },
      ],
      { initialEntries: ['/settings'] },
    )
    render(<RouterProvider router={router} />)

    await user.click(screen.getByText('Go elsewhere'))
    expect(await screen.findByText('You have unsaved changes')).toBeInTheDocument()

    act(() => setDirtyFromOutside(false))
    expect(await screen.findByText('Somewhere else entirely')).toBeInTheDocument()
  })
})

describe('moving between settings sections', () => {
  it('never interrupts a hash change, because nothing is unmounted by one', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.click(screen.getByText('Edit something'))
    await user.click(screen.getByText('Taxes section'))

    expect(await screen.findByText('hash:#taxes')).toBeInTheDocument()
    expect(screen.queryByText('You have unsaved changes')).not.toBeInTheDocument()
  })
})

describe('refreshing or closing the tab', () => {
  it('registers a beforeunload warning only while there is something to lose', async () => {
    const user = userEvent.setup()
    const add = vi.spyOn(window, 'addEventListener')
    const remove = vi.spyOn(window, 'removeEventListener')
    try {
      renderApp()
      expect(add.mock.calls.filter(([type]) => type === 'beforeunload')).toHaveLength(0)

      await user.click(screen.getByText('Edit something'))
      expect(add.mock.calls.filter(([type]) => type === 'beforeunload')).toHaveLength(1)

      await user.click(screen.getByText('Save'))
      expect(remove.mock.calls.filter(([type]) => type === 'beforeunload')).toHaveLength(1)
    } finally {
      add.mockRestore()
      remove.mockRestore()
    }
  })

  it('asks the browser to confirm, in the only two ways a browser accepts', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.click(screen.getByText('Edit something'))

    const event = new Event('beforeunload', { cancelable: true })
    fireEvent(window, event)

    // `preventDefault` is the modern contract and is what browsers read now.
    expect(event.defaultPrevented).toBe(true)
    // `returnValue` is the older one, still needed, and jsdom models it as the
    // legacy boolean cancel flag rather than as a string -- so the empty-string
    // assignment arrives here as `false`, which is the cancelled state. What
    // matters is that the handler sets it at all; a browser reads it as text.
    expect(event.returnValue).toBeFalsy()
  })
})
