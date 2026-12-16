import { Plus } from 'lucide-react'
import { useState } from 'react'

import { Alert, Button, Field, Input, Select } from '@/components/ui'
import { TaxSelectionControl } from '@/features/taxes/components/TaxSelectionControl'
import { parseMoneyToMinor } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'
import type { RentalChargeKind } from '@/types/database'

import {
  ADDABLE_CHARGE_KINDS,
  CHARGE_KIND_LABELS,
  CHARGE_KIND_PLACEHOLDERS,
  type QuoteLine,
} from '../pricing'

export interface AddChargeFormProps {
  currency: string
  onAdd: (line: QuoteLine) => void | Promise<unknown>
  isPending?: boolean
  rentalCommenced?: boolean
}

/**
 * Adding one charge to a contract.
 *
 * A discount is entered as a normal positive amount and stored negative, so
 * nobody has to know that the column is signed. "Charge tax on this" is asked
 * rather than assumed: what is taxable differs by country, and a fixed rule
 * would be wrong somewhere.
 */
export function AddChargeForm({
  currency,
  onAdd,
  isPending = false,
  rentalCommenced = false,
}: AddChargeFormProps) {
  const [kind, setKind] = useState<RentalChargeKind | 'discount'>('other')
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [taxIds, setTaxIds] = useState<readonly string[] | null>(null)
  const [taxResetKey, setTaxResetKey] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (taxIds === null) return
    const trimmed = description.trim()
    if (trimmed === '') {
      setError('Say what this charge is for.')
      return
    }

    const minor = parseMoneyToMinor(amount, currency)
    if (minor === null || minor <= 0) {
      setError('Enter an amount above zero.')
      return
    }

    setError(null)
    try {
      await onAdd({
        kind,
        description: trimmed,
        quantity: 1,
        unitAmountMinor: minor,
        amountMinor: kind === 'discount' ? -minor : minor,
        isTaxable: (taxIds ?? []).length > 0,
        taxIds: taxIds ?? [],
      })
    } catch (cause) {
      setError(toErrorMessage(cause))
      return
    }

    setDescription('')
    setAmount('')
    // A deliberate exemption applies only to this charge. Start the next one
    // from the shared default-tax policy rather than carrying [] forward.
    setTaxIds(null)
    setTaxResetKey((key) => key + 1)
  }

  return (
    <div className="border-line bg-surface-muted space-y-3 rounded-md border p-3">
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr_8rem]">
        <Field label="Type">
          <Select
            value={kind}
            onChange={(event) => setKind(event.target.value as RentalChargeKind)}
            options={[
              ...ADDABLE_CHARGE_KINDS.map((value) => ({
                value,
                label: CHARGE_KIND_LABELS[value],
              })),
              { value: 'discount', label: CHARGE_KIND_LABELS.discount },
            ]}
          />
        </Field>

        <Field label="Description">
          <Input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder={CHARGE_KIND_PLACEHOLDERS[kind]}
            maxLength={200}
          />
        </Field>

        <Field label="Amount">
          <Input
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="decimal"
            placeholder="0.00"
          />
        </Field>
      </div>

      {kind === 'insurance' && rentalCommenced ? (
        <Alert tone="caution" title="Protection cannot be added now">
          Vehicle protection must be agreed before the rental commences. Choose another charge type
          for a separate service.
        </Alert>
      ) : null}

      <TaxSelectionControl
        key={taxResetKey}
        selectedTaxIds={taxIds}
        onChange={setTaxIds}
        label="Charge taxes"
        hint="Taxes applied to this additional charge."
      />

      <div className="flex flex-wrap justify-end gap-3">
        <Button
          variant="secondary"
          size="sm"
          leadingIcon={<Plus />}
          onClick={() => void submit()}
          disabled={taxIds === null || (kind === 'insurance' && rentalCommenced)}
          isLoading={isPending}
        >
          Add charge
        </Button>
      </div>

      {error ? (
        <Alert tone="critical" title="The charge was not added">
          {error}
        </Alert>
      ) : null}
    </div>
  )
}
