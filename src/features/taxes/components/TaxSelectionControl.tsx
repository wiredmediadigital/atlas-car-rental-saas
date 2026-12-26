import { useEffect, useMemo, useRef } from 'react'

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
 *
 * W2-F03. It used to render the active taxes and nothing else, while quietly
 * carrying whatever was already selected. So when an agency archived a tax, a
 * product still holding that tax showed no sign of it, offered no control that
 * could remove it, and submitted it again on every save — where the server
 * refused the whole selection. The administrator was locked out of correcting
 * the very configuration that was blocking them, and the only way out, the
 * "Select all" and "No taxes" shortcuts, was not even rendered unless the
 * agency happened to have two or more active taxes left.
 *
 * An attached tax is now always shown, whatever its state, and can always be
 * removed. A selection the agency cannot honour says so before the save rather
 * than after it.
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

  const all = useMemo(() => query.data ?? [], [query.data])
  const activeRows = useMemo(() => all.filter((row) => row.archived_at === null), [all])
  const activeIds = useMemo(() => activeRows.map((row) => row.tax_id), [activeRows])
  const activeKey = activeIds.join(',')

  useEffect(() => {
    if (!initialized.current && !query.isLoading && !query.isError && selectedTaxIds === null) {
      initialized.current = true
      onChange(activeKey === '' ? [] : activeKey.split(','))
    }
  }, [activeKey, onChange, query.isError, query.isLoading, selectedTaxIds])

  const selected = useMemo(
    () => (selectedTaxIds ? [...selectedTaxIds] : activeIds),
    [selectedTaxIds, activeIds],
  )

  /**
   * Taxes this item still carries that the agency has retired. They are the
   * reason a save is being refused, so they are shown rather than hidden.
   */
  const retainedArchived = useMemo(
    () => all.filter((row) => row.archived_at !== null && selected.includes(row.tax_id)),
    [all, selected],
  )

  /**
   * Selected ids this agency has no tax for at all. It should not happen, and
   * if it ever does the operator still needs a control that removes it rather
   * than a save that fails with nothing on screen to act on.
   */
  const unknownSelected = useMemo(
    () => selected.filter((id) => !all.some((row) => row.tax_id === id)),
    [all, selected],
  )

  if (query.isError) return <Alert tone="critical">Could not load tax configuration.</Alert>
  if (query.isLoading) return <p className="text-ink-subtle text-sm">Loading tax configuration…</p>

  const hasProblem = retainedArchived.length > 0 || unknownSelected.length > 0

  if (activeRows.length === 0 && !hasProblem) {
    return (
      <Field label={label} hint="No agency taxes are configured; this charge will be untaxed.">
        <p className="text-ink-subtle rounded-md border border-dashed p-3 text-sm">
          No configured taxes
        </p>
      </Field>
    )
  }

  const toggle = (taxId: string) => {
    onChange(
      selected.includes(taxId) ? selected.filter((id) => id !== taxId) : [...selected, taxId],
    )
  }

  const remove = (taxId: string) => onChange(selected.filter((id) => id !== taxId))

  // The compact single-checkbox form is only honest when one active tax is the
  // whole story. Anything else gets the list, with the shortcuts.
  const compact = activeRows.length === 1 && !hasProblem

  return (
    <Field label={label} hint={hint}>
      <div className="space-y-2">
        {retainedArchived.length > 0 ? (
          <Alert tone="caution" title="This item still carries an archived tax">
            {retainedArchived.map((row) => row.display_name).join(', ')}{' '}
            {retainedArchived.length === 1 ? 'has' : 'have'} been archived, so this item cannot be
            saved or added to a rental while still attached to{' '}
            {retainedArchived.length === 1 ? 'it' : 'them'}. Remove{' '}
            {retainedArchived.length === 1 ? 'it' : 'them'} below and choose an active tax instead,
            or leave the item with no tax. Restoring the archived tax in Settings is the other way
            back.
          </Alert>
        ) : null}

        {unknownSelected.length > 0 ? (
          <Alert tone="caution" title="This item carries a tax this agency does not have">
            {unknownSelected.length === 1 ? 'One tax' : `${unknownSelected.length} taxes`} on this
            item no longer exist in this agency. Remove{' '}
            {unknownSelected.length === 1 ? 'it' : 'them'} below before saving.
          </Alert>
        ) : null}

        <div className={compact ? 'rounded-md border px-3 py-2' : 'space-y-2'}>
          {compact ? (
            <label className="text-ink flex items-center gap-2 text-[0.8125rem]">
              <input
                type="checkbox"
                checked={selected.includes(activeIds[0]!)}
                disabled={disabled}
                onChange={() => toggle(activeIds[0]!)}
                className="accent-brand-600 size-4 rounded"
              />
              Include in the tax base
              <span className="text-ink-subtle">({formatTaxRatePpm(activeRows[0]!.rate_ppm)})</span>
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
                  Select all active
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

              {activeRows.length > 0 ? (
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                  {activeRows.map((row) => (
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
              ) : (
                <p className="text-ink-subtle text-[0.8125rem]">
                  This agency has no active taxes. Leave the item untaxed, or restore a tax in
                  Settings.
                </p>
              )}

              {retainedArchived.map((row) => (
                <label
                  key={row.tax_id}
                  className="text-ink flex items-center gap-1.5 text-[0.8125rem]"
                >
                  <input
                    type="checkbox"
                    checked
                    disabled={disabled}
                    onChange={() => remove(row.tax_id)}
                    className="accent-caution-600 size-4 rounded"
                  />
                  {row.display_name} ({formatTaxRatePpm(row.rate_ppm)})
                  <span className="text-ink-subtle">— archived</span>
                </label>
              ))}

              {unknownSelected.map((taxId) => (
                <label key={taxId} className="text-ink flex items-center gap-1.5 text-[0.8125rem]">
                  <input
                    type="checkbox"
                    checked
                    disabled={disabled}
                    onChange={() => remove(taxId)}
                    className="accent-caution-600 size-4 rounded"
                  />
                  Unavailable tax
                  <span className="text-ink-subtle">— no longer in this agency</span>
                </label>
              ))}
            </>
          )}
        </div>
      </div>
    </Field>
  )
}
