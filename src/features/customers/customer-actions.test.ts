import { describe, expect, it } from 'vitest'

import {
  availableCustomerActions,
  customerActionLabel,
  CUSTOMER_ACTION_TAB,
  isCustomerAction,
  type CustomerActionContext,
} from './customer-actions'

const context = (over: Partial<CustomerActionContext> = {}): CustomerActionContext => ({
  isArchived: false,
  activeRentalId: null,
  canRecordPayment: true,
  canAddDocument: true,
  canManageEligibility: true,
  eligibilityState: 'can_rent',
  ...over,
})

describe('which actions a desk is offered', () => {
  it('offers everything to a manager on a live customer with a car out', () => {
    expect(availableCustomerActions(context({ activeRentalId: 'r-1' }))).toEqual([
      'new-reservation',
      'view-current-rental',
      'record-on-account',
      'add-document',
      'manage-eligibility',
    ])
  })

  it('does not offer a current rental to a customer who has none', () => {
    expect(availableCustomerActions(context())).not.toContain('view-current-rental')
  })

  /*
   * An archived customer cannot be put on a new contract and cannot have
   * identification added. Offering either and then failing would teach people
   * that the interface is unreliable; section 5.8 asks for context-sensitive.
   */
  it('withdraws everything that writes when the customer is archived', () => {
    const offered = availableCustomerActions(context({ isArchived: true }))

    expect(offered).not.toContain('new-reservation')
    expect(offered).not.toContain('record-on-account')
    expect(offered).not.toContain('add-document')
  })

  it('still lets an archived customer’s current rental be opened', () => {
    const offered = availableCustomerActions(context({ isArchived: true, activeRentalId: 'r-9' }))

    expect(offered).toContain('view-current-rental')
  })

  it('offers no money action without permission to record a payment', () => {
    expect(availableCustomerActions(context({ canRecordPayment: false }))).not.toContain(
      'record-on-account',
    )
  })

  it('offers no identification action without permission to record one', () => {
    expect(availableCustomerActions(context({ canAddDocument: false }))).not.toContain(
      'add-document',
    )
  })

  it('offers no eligibility action to a role that may not change it', () => {
    expect(availableCustomerActions(context({ canManageEligibility: false }))).not.toContain(
      'manage-eligibility',
    )
  })

  /*
   * Lifting a "do not rent" is not this dialog's job -- the panel hides its
   * own control in that state too -- so the quick action is absent rather
   * than present and refused.
   */
  it('offers no eligibility action against a customer already marked Do not rent', () => {
    expect(availableCustomerActions(context({ eligibilityState: 'do_not_rent' }))).not.toContain(
      'manage-eligibility',
    )
  })

  it('still offers it against a flagged or restricted customer', () => {
    for (const state of ['flagged', 'restricted'] as const) {
      expect(availableCustomerActions(context({ eligibilityState: state }))).toContain(
        'manage-eligibility',
      )
    }
  })
})

describe('where each action goes', () => {
  it('sends each panel-owned intent to the tab that owns the workflow', () => {
    expect(CUSTOMER_ACTION_TAB['record-on-account']).toBe('financials')
    expect(CUSTOMER_ACTION_TAB['add-document']).toBe('documents')
    expect(CUSTOMER_ACTION_TAB['manage-eligibility']).toBe('overview')
  })

  it('leaves the two that navigate away from the customer without a tab', () => {
    expect(CUSTOMER_ACTION_TAB['new-reservation']).toBeNull()
    expect(CUSTOMER_ACTION_TAB['view-current-rental']).toBeNull()
  })

  it('names every action in words a desk would use', () => {
    expect(customerActionLabel('record-on-account')).toBe('Money on account')
    expect(customerActionLabel('manage-eligibility')).toBe('Manage eligibility')
  })

  it('recognises its own intents and refuses anything else', () => {
    expect(isCustomerAction('add-document')).toBe(true)
    expect(isCustomerAction('delete-everything')).toBe(false)
    expect(isCustomerAction(null)).toBe(false)
  })
})
