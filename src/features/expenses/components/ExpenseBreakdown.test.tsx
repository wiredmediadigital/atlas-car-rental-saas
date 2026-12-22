import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { ReportExpenseRow } from '@/types/database'

import { ExpenseBreakdown } from './ExpenseBreakdown'

const row = (overrides: Partial<ReportExpenseRow> = {}): ReportExpenseRow => ({
  dimension_id: 'cat-1',
  dimension_key: null,
  dimension_label: 'Fuel',
  dimension_archived: false,
  currency: 'USD',
  gross_minor: 12000,
  tax_minor: 0,
  net_minor: 12000,
  expense_count: 1,
  last_incurred_on: '2026-12-10',
  ...overrides,
})

describe('ExpenseBreakdown', () => {
  it('shows the authoritative period total and makes a group keyboard-operable as a button', () => {
    const onSelect = vi.fn()
    render(
      <ExpenseBreakdown
        rows={[row()]}
        dimension="category"
        period="December 2026"
        locale="en-US"
        isLoading={false}
        activeKey={null}
        onDimension={vi.fn()}
        onSelect={onSelect}
        onClear={vi.fn()}
      />,
    )
    expect(screen.getByText('December 2026')).toBeTruthy()
    expect(screen.getByText('Total')).toBeTruthy()
    const button = screen.getByRole('button', { name: /Fuel/ })
    fireEvent.click(button)
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ dimension_id: 'cat-1' }))
    expect(button.getAttribute('aria-pressed')).toBe('false')
  })

  it('keeps mixed currencies separate and supports a currency-scoped view', () => {
    render(
      <ExpenseBreakdown
        rows={[
          row(),
          row({
            dimension_id: 'cat-eur',
            currency: 'EUR',
            gross_minor: 5000,
            dimension_label: 'Insurance',
          }),
        ]}
        dimension="category"
        period="December 2026"
        locale="en-US"
        isLoading={false}
        activeKey={null}
        onDimension={vi.fn()}
        onSelect={vi.fn()}
        onClear={vi.fn()}
      />,
    )
    expect(screen.getByText(/USD ·/)).toBeTruthy()
    expect(screen.getByText(/EUR ·/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Breakdown currency'), { target: { value: 'EUR' } })
    expect(screen.getByRole('button', { name: /Insurance/ })).toBeTruthy()
  })

  it('supports the missing-supplier group without inventing an id', () => {
    const onSelect = vi.fn()
    render(
      <ExpenseBreakdown
        rows={[row({ dimension_id: null, dimension_label: 'No supplier recorded' })]}
        dimension="vendor"
        period="December 2026"
        locale="en-US"
        isLoading={false}
        activeKey="__no_supplier__"
        onDimension={vi.fn()}
        onSelect={onSelect}
        onClear={vi.fn()}
      />,
    )
    const group = screen.getByRole('button', { name: /No supplier recorded/ })
    expect(group.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Clear breakdown filter' })).toBeTruthy()
    fireEvent.click(group)
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ dimension_id: null }))
  })

  it('supports arrow-key navigation between breakdown tabs', () => {
    const onDimension = vi.fn()
    render(
      <ExpenseBreakdown
        rows={[row()]}
        dimension="category"
        period="December 2026"
        locale="en-US"
        isLoading={false}
        activeKey={null}
        onDimension={onDimension}
        onSelect={vi.fn()}
        onClear={vi.fn()}
      />,
    )
    const category = screen.getByRole('tab', { name: 'Category' })
    fireEvent.keyDown(category, { key: 'ArrowRight' })
    expect(onDimension).toHaveBeenCalledWith('allocation')
  })
})
