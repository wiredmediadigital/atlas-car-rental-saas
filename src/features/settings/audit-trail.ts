import { getSupabaseClient } from '@/lib/supabase/client'
import { toAppError } from '@/lib/supabase/errors'
import type { OrganizationAuditEntryRow } from '@/types/database'

/**
 * P-8. What happened in this agency, in order.
 *
 * Ten tables record history in this product — team changes, protection
 * decisions, expense and financing corrections, eligibility decisions,
 * assignment corrections, second-factor changes, charge decisions and
 * vehicles leaving the fleet. Each has its own shape, and until now an agency
 * could read none of them as one list.
 *
 * The server does the merging, which is the only place it can be done without
 * ten round trips and without the client deciding what order things happened
 * in.
 */

export type AuditCategory =
  | 'team'
  | 'protection'
  | 'expense'
  | 'financing'
  | 'eligibility'
  | 'assignment'
  | 'security'
  | 'charges'
  | 'fleet'

export type AuditEntry = Readonly<OrganizationAuditEntryRow>

export const AUDIT_CATEGORY_LABELS: Readonly<Record<AuditCategory, string>> = {
  team: 'People',
  protection: 'Protection',
  expense: 'Expenses',
  financing: 'Financing',
  eligibility: 'Customers',
  assignment: 'Vehicle assignment',
  security: 'Security',
  charges: 'Charges',
  fleet: 'Fleet',
}

export function auditCategoryLabel(category: string): string {
  return AUDIT_CATEGORY_LABELS[category as AuditCategory] ?? 'Other'
}

export const AUDIT_PAGE_SIZE = 100

export async function fetchAuditTrail(
  organizationId: string,
  from: string,
  to: string,
  offset = 0,
  limit = AUDIT_PAGE_SIZE,
): Promise<AuditEntry[]> {
  const { data, error } = await getSupabaseClient().rpc('organization_audit_trail', {
    p_organization_id: organizationId,
    p_from: from,
    p_to: to,
    p_limit: limit,
    p_offset: offset,
  })
  if (error) throw toAppError(error)
  return data ?? []
}
