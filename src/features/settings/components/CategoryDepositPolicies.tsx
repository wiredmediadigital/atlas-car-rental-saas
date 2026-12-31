import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { Alert, Badge, Button, Card, CardBody, CardHeader, Input, useToast } from '@/components/ui'
import { setVehicleCategoryDeposit } from '@/features/vehicles/categories'
import { useVehicleCategories, vehicleKeys } from '@/features/vehicles/queries'
import { useOrganization } from '@/features/workspace/workspace-context'
import { formatMoney, minorToDecimalString, parseMoneyToMinor } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'

export interface CategoryDepositPoliciesProps {
  canEdit: boolean
  /** The agency default, so an inherited row can show what it inherits. */
  agencyDefaultMinor: number
}

export const INVALID_CATEGORY_DEPOSIT_MESSAGE =
  'Enter a deposit amount in the agency currency, or clear the box to inherit.'

/**
 * Per-category security deposit overrides. RD-2, section 6.2.
 *
 * THE ONE THING TO UNDERSTAND HERE IS THAT BLANK AND ZERO ARE DIFFERENT.
 * A blank box means "this category has no policy of its own, use the agency
 * default". A box containing 0 means "a vehicle in this category requires no
 * deposit at all". Those are different commercial statements and the database
 * stores them differently -- null against 0 -- so the form must never quietly
 * turn one into the other. Clearing the box sends null; typing 0 sends 0.
 *
 * The categories, the amounts and the effective figures all come from the
 * agency's own data through `vehicle_category_list`, which is the same record
 * the category management screen reads. Nothing here is hardcoded: an agency
 * with no categories sees that it has none rather than a worked example.
 */
export function CategoryDepositPolicies({
  canEdit,
  agencyDefaultMinor,
}: CategoryDepositPoliciesProps) {
  const organization = useOrganization()
  const categoriesQuery = useVehicleCategories()
  const client = useQueryClient()
  const toast = useToast()

  /** Edits in flight, by category id. Absent means "showing what is stored". */
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)

  const currency = organization.default_currency
  const cash = (minor: number) => formatMoney(minor, currency)

  const save = useMutation({
    mutationFn: ({
      categoryId,
      depositMinor,
    }: {
      categoryId: string
      depositMinor: number | null
    }) => setVehicleCategoryDeposit(categoryId, depositMinor),
    onSuccess: async (_row, variables) => {
      await client.invalidateQueries({ queryKey: vehicleKeys.categories(organization.id) })
      setDrafts((current) => {
        const next = { ...current }
        delete next[variables.categoryId]
        return next
      })
      toast.success(
        variables.depositMinor === null
          ? 'Category deposit cleared. It inherits the agency default again.'
          : 'Category deposit saved.',
      )
    },
    onError: (failure) => setError(toErrorMessage(failure)),
    onSettled: () => setSavingId(null),
  })

  function commit(categoryId: string, raw: string) {
    setError(null)
    const trimmed = raw.trim()

    // Blank clears the override. This is the ONLY way to restore inheritance,
    // and it is deliberately distinct from typing 0.
    if (trimmed === '') {
      setSavingId(categoryId)
      save.mutate({ categoryId, depositMinor: null })
      return
    }

    const minor = parseMoneyToMinor(trimmed, currency)
    if (minor === null || minor < 0 || minor > Number.MAX_SAFE_INTEGER) {
      setError(INVALID_CATEGORY_DEPOSIT_MESSAGE)
      return
    }
    setSavingId(categoryId)
    save.mutate({ categoryId, depositMinor: minor })
  }

  const categories = categoriesQuery.data ?? []

  return (
    <Card>
      <CardHeader
        title="Deposit by vehicle category"
        description="An optional deposit for a whole category. Leave a box empty to inherit the agency default; enter 0 to require no deposit for that category. A vehicle can still override its category."
      />
      <CardBody className="space-y-3">
        {categoriesQuery.isPending ? (
          <p className="text-ink-subtle text-[0.8125rem]">Loading categories…</p>
        ) : categories.length === 0 ? (
          <p className="text-ink-subtle text-[0.8125rem]">
            This agency has no vehicle categories yet. Categories are created in Fleet, and any you
            add will appear here.
          </p>
        ) : (
          <ul className="divide-edge divide-y">
            {categories.map((category) => {
              const isInherited = category.deposit_minor === null
              const stored = isInherited
                ? ''
                : minorToDecimalString(category.deposit_minor!, currency)
              const value = drafts[category.id] ?? stored
              const isBusy = savingId === category.id && save.isPending

              return (
                <li key={category.id} className="flex flex-wrap items-center gap-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="text-[0.875rem] font-medium">{category.name}</span>
                    <span className="text-ink-subtle block text-[0.6875rem]">
                      {category.active_vehicle_count} vehicle
                      {category.active_vehicle_count === 1 ? '' : 's'} · effective{' '}
                      <span data-numeric="">{cash(category.effective_deposit_minor)}</span>
                    </span>
                  </span>

                  <Badge tone={isInherited ? 'neutral' : 'info'}>
                    {isInherited ? `Inherited ${cash(agencyDefaultMinor)}` : 'Set here'}
                  </Badge>

                  <span className="w-32">
                    <Input
                      value={value}
                      inputMode="decimal"
                      disabled={!canEdit || isBusy}
                      placeholder="Inherit"
                      aria-label={`${category.name} deposit (${currency})`}
                      onChange={(event) =>
                        setDrafts((current) => ({ ...current, [category.id]: event.target.value }))
                      }
                      onBlur={(event) => {
                        if ((drafts[category.id] ?? stored) !== stored)
                          commit(category.id, event.target.value)
                      }}
                    />
                  </span>

                  {canEdit && !isInherited ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => commit(category.id, '')}
                    >
                      Clear
                    </Button>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}

        {error ? <Alert tone="critical">{error}</Alert> : null}
      </CardBody>
    </Card>
  )
}
