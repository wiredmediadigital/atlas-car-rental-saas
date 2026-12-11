export interface TaxConfigurationRow {
  tax_id: string
  organization_id: string
  tax_code: string
  display_name: string
  rate_ppm: number
  registration_identifier: string | null
  version: number
  effective_from: string
  effective_to: string | null
  archived_at: string | null
  active_tax_count: number
  legacy_compatible: boolean
  transaction_block_reason: string | null
}
