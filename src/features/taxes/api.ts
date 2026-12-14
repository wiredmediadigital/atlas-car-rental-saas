import { getSupabaseClient } from '@/lib/supabase/client'
import { toAppError } from '@/lib/supabase/errors'

import type { TaxConfigurationRow, TaxDocumentFacts } from './types'

export async function fetchRentalTaxDocumentFacts(rentalId: string): Promise<TaxDocumentFacts> {
  const { data, error } = await getSupabaseClient().rpc('rental_tax_document_facts', {
    p_rental_id: rentalId,
  })
  if (error) throw toAppError(error)
  return data as unknown as TaxDocumentFacts
}

export async function listOrganizationTaxes(
  organizationId: string,
): Promise<TaxConfigurationRow[]> {
  const { data, error } = await getSupabaseClient().rpc('organization_tax_list', {
    p_organization_id: organizationId,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

export async function createOrganizationTax(input: {
  organizationId: string
  taxCode: string
  displayName: string
  ratePpm: number
  registrationIdentifier?: string
}): Promise<string> {
  const { data, error } = await getSupabaseClient().rpc('organization_tax_create', {
    p_organization_id: input.organizationId,
    p_tax_code: input.taxCode,
    p_display_name: input.displayName,
    p_rate_ppm: input.ratePpm,
    p_registration_identifier: input.registrationIdentifier || null,
  })
  if (error) throw toAppError(error)
  return data
}

export async function updateOrganizationTax(input: {
  taxId: string
  displayName: string
  ratePpm: number
  registrationIdentifier?: string
}): Promise<void> {
  const { error } = await getSupabaseClient().rpc('organization_tax_update', {
    p_tax_id: input.taxId,
    p_display_name: input.displayName,
    p_rate_ppm: input.ratePpm,
    p_registration_identifier: input.registrationIdentifier || null,
  })
  if (error) throw toAppError(error)
}

export async function archiveOrganizationTax(taxId: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc('organization_tax_archive', { p_tax_id: taxId })
  if (error) throw toAppError(error)
}

export async function restoreOrganizationTax(taxId: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc('organization_tax_restore', { p_tax_id: taxId })
  if (error) throw toAppError(error)
}
