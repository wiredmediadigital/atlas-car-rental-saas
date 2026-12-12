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

export interface TaxDocumentFactComponent {
  tax_id: string | null
  tax_version_id: string | null
  tax_code: string | null
  display_name: string | null
  rate_ppm: number | null
  registration_identifier: string | null
  taxable_base_minor: number | null
  tax_minor: number | null
}

export interface TaxDocumentFacts {
  document_version: number
  contract: string
  tax_treatment: string
  allocation_available: boolean
  legacy: TaxDocumentFactComponent | null
  components: TaxDocumentFactComponent[]
  total_tax_minor: number
}
