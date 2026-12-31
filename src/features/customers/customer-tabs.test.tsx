import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { CustomerTabs, customerPanelId, customerTabId } from './components/CustomerTabs'

/*
 * RD-1, section 5.9. `role="tab"` is a promise about behaviour. A strip that
 * announces itself as a tablist and then behaves like five unrelated buttons
 * tells a screen-reader user to expect arrow keys that are not there.
 */
function renderTabs(tab: 'overview' | 'rentals' | 'financials' | 'documents' | 'activity') {
  const onChange = vi.fn()
  render(<CustomerTabs tab={tab} onChange={onChange} />)
  return { onChange }
}

describe('the tab strip keeps the promise its role makes', () => {
  it('is one stop in the tab order, not five', () => {
    renderTabs('overview')

    const tabs = screen.getAllByRole('tab')
    expect(tabs.filter((tab) => tab.getAttribute('tabindex') === '0')).toHaveLength(1)
    expect(tabs.filter((tab) => tab.getAttribute('tabindex') === '-1')).toHaveLength(4)
  })

  it('puts the one stop on the selected tab', () => {
    renderTabs('documents')

    expect(screen.getByRole('tab', { name: 'Documents' })).toHaveAttribute('tabindex', '0')
  })

  it('moves to the next tab on the right arrow', async () => {
    const { onChange } = renderTabs('overview')

    screen.getByRole('tab', { name: 'Overview' }).focus()
    await userEvent.keyboard('{ArrowRight}')

    expect(onChange).toHaveBeenCalledWith('rentals')
  })

  it('moves to the previous tab on the left arrow', async () => {
    const { onChange } = renderTabs('rentals')

    screen.getByRole('tab', { name: 'Rentals' }).focus()
    await userEvent.keyboard('{ArrowLeft}')

    expect(onChange).toHaveBeenCalledWith('overview')
  })

  it('wraps around at both ends rather than stopping dead', async () => {
    const first = renderTabs('overview')
    screen.getByRole('tab', { name: 'Overview' }).focus()
    await userEvent.keyboard('{ArrowLeft}')
    expect(first.onChange).toHaveBeenCalledWith('activity')
  })

  it('jumps to the first and last tab on Home and End', async () => {
    const { onChange } = renderTabs('financials')

    screen.getByRole('tab', { name: 'Financials' }).focus()
    await userEvent.keyboard('{Home}')
    expect(onChange).toHaveBeenCalledWith('overview')

    await userEvent.keyboard('{End}')
    expect(onChange).toHaveBeenCalledWith('activity')
  })

  it('leaves other keys to the browser', async () => {
    const { onChange } = renderTabs('overview')

    screen.getByRole('tab', { name: 'Overview' }).focus()
    await userEvent.keyboard('{ArrowDown}')

    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('what the tabs say about the panel they show', () => {
  it('points the selected tab at the panel that is actually in the document', () => {
    renderTabs('rentals')

    expect(screen.getByRole('tab', { name: 'Rentals' })).toHaveAttribute(
      'aria-controls',
      customerPanelId('rentals'),
    )
  })

  /*
   * Only the selected panel is mounted -- rendering all five would fire every
   * query on every visit -- so the others name no panel at all. An
   * aria-controls pointing at an id that is not there is a worse promise
   * than none.
   */
  it('has the unselected tabs name no panel', () => {
    renderTabs('rentals')

    expect(screen.getByRole('tab', { name: 'Overview' })).not.toHaveAttribute('aria-controls')
  })

  it('gives every tab a stable id a panel can point back at', () => {
    renderTabs('overview')

    expect(screen.getByRole('tab', { name: 'Activity' })).toHaveAttribute(
      'id',
      customerTabId('activity'),
    )
  })

  it('says which of the five is selected', () => {
    renderTabs('activity')

    expect(screen.getByRole('tab', { name: 'Activity' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'false')
  })

  it('names the strip itself', () => {
    renderTabs('overview')

    expect(screen.getByRole('tablist', { name: /customer sections/i })).toBeInTheDocument()
  })
})
