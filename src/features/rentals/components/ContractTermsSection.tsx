import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import {
  Alert,
  Card,
  CardBody,
  CardHeader,
  Field,
  Input,
  SaveBar,
  Textarea,
  useToast,
} from '@/components/ui'
import { TaxConfigurationPanel } from '@/features/taxes/components/TaxConfigurationPanel'
import { OptionalProductsSection } from './OptionalProductsSection'
import { updateOrganizationSettings } from '@/features/workspace/api'
import { useOrganizationSettings } from '@/features/workspace/useOrganizationSettings'
import { useOrganization } from '@/features/workspace/workspace-context'
import { queryKeys } from '@/lib/query/keys'
import { toErrorMessage } from '@/lib/supabase/errors'
import { minorToDecimalString, parseMoneyToMinor } from '@/lib/money/money'

export interface ContractTermsSectionProps {
  canEdit: boolean
  /** Lets Settings mark the section as holding unsaved edits. */
  onDirtyChange?: (isDirty: boolean) => void
}

/**
 * The five clauses that are printed as their own headed paragraphs.
 *
 * Each gets the full width of the card. Two columns of short textareas fitted
 * more onto the screen and made every one of them harder to write in, which is
 * the wrong trade for a field that holds a paragraph somebody's lawyer wrote.
 */
const POLICIES = [
  {
    key: 'fuel_policy',
    label: 'Fuel',
    hint: 'What state the tank must come back in, and what is charged if it does not.',
    placeholder: 'Return with the same fuel level as at collection.',
  },
  {
    key: 'mileage_policy',
    label: 'Mileage',
    hint: 'Any distance included, and the rate beyond it.',
    placeholder: '',
  },
  {
    key: 'late_return_policy',
    label: 'Late return',
    hint: 'What happens when a vehicle comes back after its return time.',
    placeholder: '',
  },
  {
    key: 'damage_policy',
    label: 'Damage',
    hint: 'Who bears what, and the excess the renter is liable for.',
    placeholder: '',
  },
  {
    key: 'deposit_policy',
    label: 'Deposit',
    hint: 'When it is taken, what it covers and when it is returned.',
    placeholder: '',
  },
] as const

/**
 * The agency's contract wording and its tax rate.
 *
 * Every clause here is the agency's own text. The product ships no legal
 * wording, because a sentence that is standard in one country is unenforceable
 * in the next, and generated boilerplate presented as valid terms would be
 * worse than presenting none at all.
 *
 * Changing any of it moves the terms to a new version. Contracts already issued
 * keep the wording they were issued under, so amending these fields cannot
 * retroactively change what somebody signed.
 */
export function ContractTermsSection({ canEdit, onDirtyChange }: ContractTermsSectionProps) {
  const organization = useOrganization()
  const settingsQuery = useOrganizationSettings()
  const client = useQueryClient()
  const toast = useToast()

  const settings = settingsQuery.data

  const [draft, setDraft] = useState<Record<string, string> | null>(null)
  const [error, setError] = useState<string | null>(null)

  const values = draft ?? {
    contract_terms: settings?.contract_terms ?? '',
    fuel_policy: settings?.fuel_policy ?? '',
    mileage_policy: settings?.mileage_policy ?? '',
    late_return_policy: settings?.late_return_policy ?? '',
    damage_policy: settings?.damage_policy ?? '',
    deposit_policy: settings?.deposit_policy ?? '',
    default_deposit_amount:
      settings === undefined
        ? ''
        : minorToDecimalString(settings?.default_deposit_minor ?? 0, organization.default_currency),
    contract_footer: settings?.contract_footer ?? '',
  }

  const save = useMutation({
    mutationFn: async () => {
      const defaultDepositMinor = parseMoneyToMinor(
        values.default_deposit_amount ?? '0',
        organization.default_currency,
      )
      if (defaultDepositMinor === null || defaultDepositMinor > Number.MAX_SAFE_INTEGER) {
        throw new Error('Enter a valid deposit amount in the agency currency.')
      }
      return updateOrganizationSettings(organization.id, {
        contract_terms: values.contract_terms?.trim() || null,
        fuel_policy: values.fuel_policy?.trim() || null,
        mileage_policy: values.mileage_policy?.trim() || null,
        late_return_policy: values.late_return_policy?.trim() || null,
        damage_policy: values.damage_policy?.trim() || null,
        deposit_policy: values.deposit_policy?.trim() || null,
        default_deposit_minor: defaultDepositMinor,
        contract_footer: values.contract_footer?.trim() || null,
      })
    },
    onSuccess: async () => {
      setDraft(null)
      setError(null)
      await client.invalidateQueries({ queryKey: queryKeys.organizationSettings(organization.id) })
      toast.success('Contract terms saved', 'New contracts will carry this wording.')
    },
    onError: (failure) => {
      const message = toErrorMessage(failure)
      setError(message)
      toast.error('Could not save the terms', message)
    },
  })

  const set = (key: string, value: string) =>
    setDraft((current) => ({ ...(current ?? values), [key]: value }))

  const isDirty = draft !== null

  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  return (
    <div className="space-y-5">
      <Alert tone="info" title="Contracts already issued do not change">
        Each contract records the version of these terms it was issued under. Editing here affects
        contracts issued from now on.
        {settings ? ` Currently on version ${settings.terms_version}.` : ''}
      </Alert>

      <TaxConfigurationPanel canEdit={canEdit} />

      <OptionalProductsSection canEdit={canEdit} />

      <Card>
        <CardHeader
          title="Policies"
          description="Each is printed as its own clause, in this order. Leave one empty and it is left out."
        />
        <CardBody className="divide-line divide-y">
          <Field
            label={`Default security deposit (${organization.default_currency})`}
            hint="Applied when a reservation is confirmed. Existing reservations stay unchanged; a manager can adjust or waive a confirmed requirement with a reason. Enter 0 when no deposit is required."
            className="pb-5"
          >
            <Input
              value={values.default_deposit_amount}
              inputMode="decimal"
              disabled={!canEdit}
              onChange={(event) => set('default_deposit_amount', event.target.value)}
            />
          </Field>
          {POLICIES.map((policy, index) => (
            <Field
              key={policy.key}
              label={policy.label}
              hint={policy.hint}
              className={index === 0 ? 'pb-5' : index === POLICIES.length - 1 ? 'pt-5' : 'py-5'}
            >
              <Textarea
                value={values[policy.key]}
                rows={3}
                maxLength={2000}
                disabled={!canEdit}
                placeholder={policy.placeholder || undefined}
                onChange={(event) => set(policy.key, event.target.value)}
              />
            </Field>
          ))}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Full terms and conditions"
          description="Printed after the policies above. Written by you or your lawyer — this product supplies no legal text."
        />
        <CardBody className="space-y-5">
          <Field label="Terms and conditions" hideLabel>
            <Textarea
              value={values.contract_terms}
              rows={12}
              maxLength={20000}
              disabled={!canEdit}
              aria-label="Full terms and conditions"
              onChange={(event) => set('contract_terms', event.target.value)}
            />
          </Field>

          <Field label="Contract footer" hint="One line at the foot of every page.">
            <Textarea
              value={values.contract_footer}
              rows={2}
              maxLength={1000}
              disabled={!canEdit}
              onChange={(event) => set('contract_footer', event.target.value)}
            />
          </Field>
        </CardBody>
      </Card>

      {error ? <Alert tone="critical">{error}</Alert> : null}

      {canEdit ? (
        <SaveBar
          isDirty={isDirty}
          isSaving={save.isPending}
          onDiscard={() => {
            setDraft(null)
            setError(null)
          }}
          onSave={() => save.mutate()}
          saveLabel="Save terms"
          message="Unsaved changes to your contract terms."
        />
      ) : null}
    </div>
  )
}
