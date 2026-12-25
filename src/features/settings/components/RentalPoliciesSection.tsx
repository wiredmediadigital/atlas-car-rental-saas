import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { Alert, Card, CardBody, CardHeader, Field, Input, SaveBar, useToast } from '@/components/ui'
import { updateOrganizationSettings } from '@/features/workspace/api'
import { useOrganizationSettings } from '@/features/workspace/useOrganizationSettings'
import { useOrganization } from '@/features/workspace/workspace-context'
import { minorToDecimalString, parseMoneyToMinor } from '@/lib/money/money'
import { queryKeys } from '@/lib/query/keys'
import { toErrorMessage } from '@/lib/supabase/errors'

export interface RentalPoliciesSectionProps {
  canEdit: boolean
  /** Lets Settings mark the section as holding unsaved edits. */
  onDirtyChange?: (isDirty: boolean) => void
}

/**
 * What to say when the box does not hold money.
 *
 * Checked before the mutation rather than inside it, and that placement is the
 * whole point. Thrown from inside, this sentence reached `toErrorMessage`,
 * which flattens an ordinary Error into "Something went wrong. Please try
 * again." — so the one person who needed to know the amount was unreadable was
 * told nothing at all. A refusal about a specific box has to name what is wrong
 * with that box.
 */
const INVALID_DEPOSIT_MESSAGE = 'Enter a valid deposit amount in the agency currency.'

/**
 * Structured operational configuration for hires.
 *
 * This section holds settings, not wording. The deposit *clause* — when a
 * deposit is taken, what it covers, when it comes back — is contract wording
 * and lives in Contract terms with the agency's other clauses. The amount is a
 * number the product acts on, so it lives here.
 *
 * The save deliberately writes `default_deposit_minor` and nothing else.
 * `app.bump_terms_version` raises the contract terms version when any of the
 * seven clause columns changes, and this column is not one of them: changing a
 * deposit amount must not issue a new version of the agency's contract wording.
 * Sending the clause columns back unchanged would be harmless today — the
 * trigger compares with `is distinct from` — but it would make this form look
 * like it owns text it does not own.
 */
export function RentalPoliciesSection({ canEdit, onDirtyChange }: RentalPoliciesSectionProps) {
  const organization = useOrganization()
  const settingsQuery = useOrganizationSettings()
  const client = useQueryClient()
  const toast = useToast()

  const settings = settingsQuery.data

  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const depositAmount =
    draft ??
    (settings === undefined
      ? ''
      : minorToDecimalString(settings?.default_deposit_minor ?? 0, organization.default_currency))

  const save = useMutation({
    mutationFn: (defaultDepositMinor: number) =>
      updateOrganizationSettings(organization.id, {
        default_deposit_minor: defaultDepositMinor,
      }),
    onSuccess: async () => {
      setDraft(null)
      setError(null)
      await client.invalidateQueries({ queryKey: queryKeys.organizationSettings(organization.id) })
      toast.success('Rental policies saved', 'New reservations will use this deposit.')
    },
    onError: (failure) => {
      const message = toErrorMessage(failure)
      setError(message)
      toast.error('Could not save the rental policies', message)
    },
  })

  const isDirty = draft !== null

  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const submit = () => {
    const defaultDepositMinor = parseMoneyToMinor(depositAmount, organization.default_currency)
    if (defaultDepositMinor === null || defaultDepositMinor > Number.MAX_SAFE_INTEGER) {
      setError(INVALID_DEPOSIT_MESSAGE)
      toast.error('Could not save the rental policies', INVALID_DEPOSIT_MESSAGE)
      return
    }
    setError(null)
    save.mutate(defaultDepositMinor)
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Security deposit"
          description="The amount asked for on a new reservation. The wording that explains it to the renter is in Contract terms."
        />
        <CardBody>
          <Field
            label={`Default security deposit (${organization.default_currency})`}
            hint="Applied when a reservation is confirmed. Existing reservations stay unchanged; a manager can adjust or waive a confirmed requirement with a reason. Enter 0 when no deposit is required."
          >
            <Input
              value={depositAmount}
              inputMode="decimal"
              disabled={!canEdit}
              onChange={(event) => setDraft(event.target.value)}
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
          onSave={submit}
          saveLabel="Save rental policies"
          message="Unsaved changes to your rental policies."
        />
      ) : null}
    </div>
  )
}
