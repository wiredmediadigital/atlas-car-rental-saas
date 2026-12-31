import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { Alert, Card, CardBody, CardHeader, Field, Input, SaveBar, useToast } from '@/components/ui'
import { updateOrganizationSettings } from '@/features/workspace/api'
import { useOrganizationSettings } from '@/features/workspace/useOrganizationSettings'
import { useOrganization } from '@/features/workspace/workspace-context'
import { minorToDecimalString, parseMoneyToMinor } from '@/lib/money/money'

import { CategoryDepositPolicies } from './CategoryDepositPolicies'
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
 * The prefix pattern is the CHECK constraint, restated so the form refuses what
 * the database would refuse and says why. `^[A-Z0-9]{2,8}$` is
 * `organization_settings_rental_reference_prefix_check`; keep them equal.
 */
export const REFERENCE_PREFIX_PATTERN = /^[A-Z0-9]{2,8}$/
export const INVALID_PREFIX_MESSAGE =
  'Use 2 to 8 capital letters or digits, with no spaces or punctuation.'

/** `compliance_reminder_lead_days` is a smallint CHECKed between 1 and 365. */
export const MIN_LEAD_DAYS = 1
export const MAX_LEAD_DAYS = 365
export const INVALID_LEAD_DAYS_MESSAGE = 'Enter a whole number of days between 1 and 365.'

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
  const [prefixDraft, setPrefixDraft] = useState<string | null>(null)
  const [leadDaysDraft, setLeadDaysDraft] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const depositAmount =
    draft ??
    (settings === undefined
      ? ''
      : minorToDecimalString(settings?.default_deposit_minor ?? 0, organization.default_currency))

  const referencePrefix =
    prefixDraft ?? (settings === undefined ? '' : (settings?.rental_reference_prefix ?? 'RNT'))
  const leadDays =
    leadDaysDraft ??
    (settings === undefined ? '' : String(settings?.compliance_reminder_lead_days ?? 30))

  /** What the next reference will look like, so the effect of the box is visible. */
  const referencePreview = `${referencePrefix || 'RNT'}-${new Date().getFullYear()}-00001`

  const save = useMutation({
    mutationFn: (next: {
      defaultDepositMinor: number
      prefix: string
      complianceLeadDays: number
    }) =>
      updateOrganizationSettings(organization.id, {
        default_deposit_minor: next.defaultDepositMinor,
        rental_reference_prefix: next.prefix,
        compliance_reminder_lead_days: next.complianceLeadDays,
      }),
    onSuccess: async () => {
      setDraft(null)
      setPrefixDraft(null)
      setLeadDaysDraft(null)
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

  const isDirty = draft !== null || prefixDraft !== null || leadDaysDraft !== null

  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const refuse = (message: string) => {
    setError(message)
    toast.error('Could not save the rental policies', message)
  }

  const submit = () => {
    const defaultDepositMinor = parseMoneyToMinor(depositAmount, organization.default_currency)
    if (defaultDepositMinor === null || defaultDepositMinor > Number.MAX_SAFE_INTEGER) {
      refuse(INVALID_DEPOSIT_MESSAGE)
      return
    }

    const prefix = referencePrefix.trim().toUpperCase()
    if (!REFERENCE_PREFIX_PATTERN.test(prefix)) {
      refuse(INVALID_PREFIX_MESSAGE)
      return
    }

    const complianceLeadDays = Number(leadDays)
    if (
      !/^\d+$/.test(leadDays.trim()) ||
      !Number.isInteger(complianceLeadDays) ||
      complianceLeadDays < MIN_LEAD_DAYS ||
      complianceLeadDays > MAX_LEAD_DAYS
    ) {
      refuse(INVALID_LEAD_DAYS_MESSAGE)
      return
    }

    setError(null)
    save.mutate({ defaultDepositMinor, prefix, complianceLeadDays })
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

      {/*
        RD-2. Category overrides sit directly under the agency default they
        inherit from, because the relationship between the two numbers is the
        thing an agency is reasoning about when it opens this screen.
      */}
      <CategoryDepositPolicies
        canEdit={canEdit}
        agencyDefaultMinor={settings?.default_deposit_minor ?? 0}
      />

      <Card>
        <CardHeader
          title="Rental reference numbers"
          description="The prefix on every new hire's reference. References already issued never change."
        />
        <CardBody>
          <Field
            label="Reference prefix"
            hint={`2 to 8 capital letters or digits. The next hire would be ${referencePreview}. Existing references, and the links, invoices and agreements that carry them, are untouched — and the counter is never reset.`}
          >
            <Input
              value={referencePrefix}
              disabled={!canEdit}
              maxLength={8}
              autoCapitalize="characters"
              spellCheck={false}
              onChange={(event) => setPrefixDraft(event.target.value.toUpperCase())}
            />
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Compliance reminders"
          description="How far ahead this agency wants to be warned that a vehicle document is running out."
        />
        <CardBody>
          <Field
            label="Warn this many days before expiry"
            hint="Between 1 and 365. This is when the warning appears, not what counts as compliant: a document is in force until its own expiry date whatever this is set to."
          >
            <Input
              value={leadDays}
              inputMode="numeric"
              disabled={!canEdit}
              onChange={(event) => setLeadDaysDraft(event.target.value)}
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
