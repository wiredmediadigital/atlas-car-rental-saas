import { useEffect, useRef } from 'react'

import { Alert, Field } from '@/components/ui'
import { formatTaxRatePpm } from '@/features/taxes/precision'

import { useOrganizationTaxes } from '../queries'

export interface TaxSelectionControlProps {
  /** null means the form has not initialized; [] is an intentional no-tax choice. */
  selectedTaxIds: readonly string[] | null
  onChange: (taxIds: string[]) => void
  label?: string
  hint?: string
  disabled?: boolean
}

/**
 * The one shared charge-level tax selector. It initializes to all currently
 * active agency taxes, but once the operator deselects a tax the empty array is
 * preserved as an explicit no-tax decision.
 */
export function TaxSelectionControl({
  selectedTaxIds,
  onChange,
  label = 'Taxes',
  hint = 'Select the applicable agency taxes. Rates are resolved and calculated by the server.',
  disabled = false,
}: TaxSelectionControlProps) {
  const query = useOrganizationTaxes()
  const initialized = useRef(false)
  const rows = (query.data ?? []).filter((row) => row.archived_at === null)
  const activeIds = rows.map((row) => row.tax_id)
  const multiple = activeIds.length > 1

  useEffect(() => {
    if (!initialized.current && !query.isLoading && !query.isError && selectedTaxIds === null) {
      initialized.current = true
      onChange(activeIds)
    }
  }, [activeIds, onChange, query.isError, query.isLoading, selectedTaxIds])

  if (query.isError) return <Alert tone="critical">Could not load tax configuration.</Alert>
  if (query.isLoading) return <p className="text-ink-subtle text-sm">Loading tax configuration…</p>
  if (rows.length === 0) {
    return (
      <Field label={label} hint="No agency taxes are configured; this charge will be untaxed.">
        <p className="text-ink-subtle rounded-md border border-dashed p-3 text-sm">
          No configured taxes
        </p>
      </Field>
    )
  }

  const selected = selectedTaxIds ?? activeIds
  const toggle = (taxId: string) => {
    onChange(
      selected.includes(taxId) ? selected.filter((id) => id !== taxId) : [...selected, taxId],
    )
  }

  return (
    <Field label={label} hint={hint}>
      <div className={multiple ? 'space-y-2' : 'rounded-md border px-3 py-2'}>
        {!multiple ? (
          <label className="text-ink flex items-center gap-2 text-[0.8125rem]">
            <input
              type="checkbox"
              checked={selected.includes(activeIds[0]!)}
              disabled={disabled}
              onChange={() => toggle(activeIds[0]!)}
              className="accent-brand-600 size-4 rounded"
            />
            Include in the tax base
            <span className="text-ink-subtle">({formatTaxRatePpm(rows[0]!.rate_ppm)})</span>
          </label>
        ) : (
          <>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[0.75rem]">
              <button
                type="button"
                className="text-brand-700 underline"
                disabled={disabled}
                onClick={() => onChange(activeIds)}
              >
                Select all
              </button>
              <button
                type="button"
                className="text-brand-700 underline"
                disabled={disabled}
                onClick={() => onChange([])}
              >
                No taxes
              </button>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {rows.map((row) => (
                <label
                  key={row.tax_id}
                  className="text-ink flex items-center gap-1.5 text-[0.8125rem]"
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(row.tax_id)}
                    disabled={disabled}
                    onChange={() => toggle(row.tax_id)}
                    className="accent-brand-600 size-4 rounded"
                  />
                  {row.display_name} ({formatTaxRatePpm(row.rate_ppm)})
                </label>
              ))}
            </div>
          </>
        )}
      </div>
    </Field>
  )
}
