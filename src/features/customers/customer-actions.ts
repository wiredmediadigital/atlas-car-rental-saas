import type { CustomerEligibilityState } from '@/types/database'

import type { CustomerTab } from './components/CustomerTabs'

/**
 * The things a desk does to a customer, offered from the header. RD-1, §5.8.
 *
 * NONE OF THESE IS A NEW WORKFLOW. Every one of them either follows a link
 * that already existed or opens the dialog the owning panel already owns —
 * the reservation form, `CustomerCreditDialog`, the identification dialog,
 * the eligibility dialog. There is deliberately no second way to take money,
 * record a document or change an eligibility decision, because a second way
 * is a second set of rules to keep in step with the first.
 *
 * WHICH IS WHY A QUICK ACTION CANNOT BYPASS A CHECK. It names a tab and an
 * intent; the panel on that tab decides whether to honour the intent, using
 * the same condition that governs its own button. A request to open the
 * eligibility dialog for somebody who may not change eligibility opens
 * nothing. The server refuses it too — these controls are a courtesy, not a
 * control, exactly as `src/lib/authz/permissions.ts` says.
 *
 * CONTEXT-SENSITIVE MEANS WHAT IT SAYS. An archived customer cannot be put on
 * a new contract, so the action is absent rather than present and broken. A
 * customer with no vehicle out has no current rental to view.
 */

export type CustomerAction =
  | 'new-reservation'
  | 'view-current-rental'
  | 'record-on-account'
  | 'add-document'
  | 'manage-eligibility'

/** The tab whose panel owns each intent. The reservation leaves the page. */
export const CUSTOMER_ACTION_TAB: Readonly<Record<CustomerAction, CustomerTab | null>> = {
  'new-reservation': null,
  'view-current-rental': null,
  'record-on-account': 'financials',
  'add-document': 'documents',
  'manage-eligibility': 'overview',
}

const ACTION_LABELS: Readonly<Record<CustomerAction, string>> = {
  'new-reservation': 'New reservation',
  'view-current-rental': 'Current rental',
  'record-on-account': 'Money on account',
  'add-document': 'Add identification',
  'manage-eligibility': 'Manage eligibility',
}

export function customerActionLabel(action: CustomerAction): string {
  return ACTION_LABELS[action]
}

export function isCustomerAction(value: unknown): value is CustomerAction {
  return typeof value === 'string' && value in CUSTOMER_ACTION_TAB
}

export interface CustomerActionContext {
  isArchived: boolean
  /** The rental this customer currently has out, if any. */
  activeRentalId: string | null
  canRecordPayment: boolean
  canAddDocument: boolean
  /** Whether this role may change eligibility at all — manager and above. */
  canManageEligibility: boolean
  eligibilityState: CustomerEligibilityState
}

/**
 * Which actions to offer, in the order a desk reaches for them.
 *
 * An eligibility decision that only an administrator may take — lifting a
 * "do not rent" — is deliberately NOT offered here to a manager. The panel
 * applies the same rule, and offering a control the panel will refuse to open
 * teaches people that the interface is unreliable.
 */
export function availableCustomerActions(context: CustomerActionContext): CustomerAction[] {
  const actions: CustomerAction[] = []

  if (!context.isArchived) actions.push('new-reservation')
  if (context.activeRentalId !== null) actions.push('view-current-rental')
  if (context.canRecordPayment && !context.isArchived) actions.push('record-on-account')
  if (context.canAddDocument && !context.isArchived) actions.push('add-document')
  if (context.canManageEligibility && context.eligibilityState !== 'do_not_rent') {
    actions.push('manage-eligibility')
  }

  return actions
}

/**
 * What the header's overflow menu would contain, and therefore whether it is a
 * menu at all.
 *
 * RD-UAT-004, owner UAT 2027-01-01. AN EMPTY MENU IS NOT A MENU. The trigger
 * was drawn whenever the reader could edit a customer, while its contents were
 * decided separately three lines further down. An archived customer has no
 * quick actions -- every one of them creates new work against somebody the
 * agency has put away -- cannot be archived again, and is usually not
 * deletable, so the button opened on nothing at all.
 *
 * SEPARATE FROM THE PAGE ON PURPOSE, for the same reason the rental filters
 * are: whether a control should exist is a predicate, and proving it through a
 * rendered page means asserting on a dropdown about something that is really a
 * decision.
 *
 * THIS IS PRESENTATION, NOT PERMISSION. Every item still carries the condition
 * it always did, and the server refuses the action whatever this decides.
 */
export interface CustomerOverflowContext {
  /** What `availableCustomerActions` returned for this customer. */
  readonly quickActions: readonly CustomerAction[]
  readonly canEdit: boolean
  readonly canDelete: boolean
  readonly isArchived: boolean
  /** The server's verdict: a customer with history is never hard-deleted. */
  readonly hasNoHistory: boolean
}

export interface CustomerOverflowMenu {
  /** Quick actions that belong in the menu rather than beside it. */
  readonly actions: CustomerAction[]
  readonly canArchive: boolean
  readonly canDeletePermanently: boolean
  /** True when the trigger would open on nothing, and so must not be drawn. */
  readonly isEmpty: boolean
}

export function customerOverflowMenu(context: CustomerOverflowContext): CustomerOverflowMenu {
  const actions = context.quickActions.filter(
    (action) => action !== 'new-reservation' && action !== 'view-current-rental',
  )
  const canArchive = context.canEdit && !context.isArchived
  const canDeletePermanently = context.canEdit && context.canDelete && context.hasNoHistory

  return {
    actions,
    canArchive,
    canDeletePermanently,
    isEmpty: actions.length === 0 && !canArchive && !canDeletePermanently,
  }
}
