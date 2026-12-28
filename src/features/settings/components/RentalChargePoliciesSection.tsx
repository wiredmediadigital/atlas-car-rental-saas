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
  Select,
  Switch,
  useToast,
} from '@/components/ui'
import { updateOrganizationSettings } from '@/features/workspace/api'
import { useOrganizationSettings } from '@/features/workspace/useOrganizationSettings'
import { useOrganization } from '@/features/workspace/workspace-context'
import { minorToDecimalString, parseMoneyToMinor } from '@/lib/money/money'
import { queryKeys } from '@/lib/query/keys'
import { toErrorMessage } from '@/lib/supabase/errors'

/**
 * E-1 to E-4: what Pevvy should CALCULATE when a vehicle comes back.
 *
 * NOT THE CONTRACT WORDING. The agency's fuel, mileage, late-return and damage
 * clauses are in Contract terms and are the operative terms the customer
 * agreed to. Nothing here replaces them, and nothing here is printed on a
 * contract. These settings decide what figure the desk is shown at return, and
 * every one of them starts switched off.
 *
 * NOTHING IS POSTED FROM HERE EITHER. A configured policy produces a PROPOSED
 * charge that a member of staff confirms, adjusts with a reason, or waives with
 * a reason. The single exception is excess distance, which keeps posting
 * automatically because an odometer reading is objective and that engine
 * already existed — which is why the mileage card below is two defaults and no
 * switch.
 */
export const FUEL_METHODS = [
  { value: 'not_configured', label: 'Do not calculate a fuel charge' },
  { value: 'per_percentage_point', label: 'Charge per percentage point short' },
] as const

export const FUEL_RETURN_RULES = [
  { value: 'full_to_full', label: 'Return full, whatever it left with' },
  { value: 'same_as_pickup', label: 'Return at the level it left with' },
] as const

export const LATE_RETURN_METHODS = [
  { value: 'not_configured', label: 'Do not calculate a late-return charge' },
  { value: 'hourly', label: 'Charge by the hour' },
  { value: 'daily', label: 'Charge by the day' },
  { value: 'hourly_then_daily', label: 'Whole days daily, the remainder hourly' },
] as const

export const DAMAGE_METHODS = [
  { value: 'not_configured', label: 'Do not propose damage charges' },
  { value: 'assessed', label: 'Propose a charge from an authorized assessment' },
] as const

export const INVALID_MONEY_MESSAGE =
  'Enter a valid amount in the agency currency, or leave it empty.'
export const INVALID_WHOLE_NUMBER_MESSAGE = 'Enter a whole number, or leave it empty.'
export const INVALID_TOLERANCE_MESSAGE = 'Enter a whole number of percentage points, 0 to 100.'
export const INVALID_GRACE_MESSAGE = 'Enter a whole number of minutes, 0 to 10080 (one week).'

/** The caution the fuel card carries, because the limit is real and not a bug. */
export const FUEL_PERCENTAGE_NOTE =
  'Pevvy records fuel as a percentage and holds no tank capacity, so a charge per litre could only be produced by inventing one. Express your price per percentage point, and say what that means in your fuel clause under Contract terms.'

export interface RentalChargePoliciesSectionProps {
  canEdit: boolean
  /** Lets Settings mark the section as holding unsaved edits. */
  onDirtyChange?: (isDirty: boolean) => void
}

type Draft = {
  fuelMethod: string
  fuelReturnRule: string
  fuelTolerancePercent: string
  fuelPerPercent: string
  fuelServiceFee: string
  defaultIncludedDistance: string
  defaultDistanceRate: string
  lateMethod: string
  lateGraceMinutes: string
  lateHourly: string
  lateDaily: string
  lateCap: string
  damageMethod: string
  damageExcessCaps: boolean
  damageRequiresEvidence: boolean
}

export function RentalChargePoliciesSection({
  canEdit,
  onDirtyChange,
}: RentalChargePoliciesSectionProps) {
  const organization = useOrganization()
  const settingsQuery = useOrganizationSettings()
  const client = useQueryClient()
  const toast = useToast()

  const settings = settingsQuery.data
  const currency = organization.default_currency
  const [draft, setDraft] = useState<Partial<Draft>>({})
  const [error, setError] = useState<string | null>(null)

  const money = (minor: number | null | undefined) =>
    minor === null || minor === undefined ? '' : minorToDecimalString(minor, currency)
  const whole = (value: number | null | undefined) =>
    value === null || value === undefined ? '' : String(value)

  const saved: Draft = {
    fuelMethod: settings?.fuel_charge_method ?? 'not_configured',
    fuelReturnRule: settings?.fuel_return_rule ?? 'full_to_full',
    fuelTolerancePercent: whole(settings?.fuel_tolerance_percent ?? 0),
    fuelPerPercent: money(settings?.fuel_charge_per_percent_minor ?? 0),
    fuelServiceFee: money(settings?.fuel_service_fee_minor ?? 0),
    defaultIncludedDistance: whole(settings?.default_included_distance ?? null),
    defaultDistanceRate: money(settings?.default_distance_rate_minor ?? null),
    lateMethod: settings?.late_return_charge_method ?? 'not_configured',
    lateGraceMinutes: whole(settings?.late_return_grace_minutes ?? 0),
    lateHourly: money(settings?.late_return_hourly_minor ?? 0),
    lateDaily: money(settings?.late_return_daily_minor ?? 0),
    lateCap: money(settings?.late_return_cap_minor ?? null),
    damageMethod: settings?.damage_charge_method ?? 'not_configured',
    damageExcessCaps: settings?.damage_excess_caps_liability ?? true,
    damageRequiresEvidence: settings?.damage_requires_evidence ?? true,
  }

  const value = <K extends keyof Draft>(key: K): Draft[K] => draft[key] ?? saved[key]
  const set = <K extends keyof Draft>(key: K, next: Draft[K]) =>
    setDraft((current) => ({ ...current, [key]: next }))

  const isDirty = (Object.keys(draft) as (keyof Draft)[]).some((key) => draft[key] !== saved[key])

  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const save = useMutation({
    mutationFn: (next: Parameters<typeof updateOrganizationSettings>[1]) =>
      updateOrganizationSettings(organization.id, next),
    onSuccess: async () => {
      setDraft({})
      setError(null)
      await client.invalidateQueries({ queryKey: queryKeys.organizationSettings(organization.id) })
      toast.success(
        'Charge policies saved',
        'They apply to rentals committed from now on. Rentals already agreed keep the policy they were agreed under.',
      )
    },
    onError: (failure) => {
      const message = toErrorMessage(failure)
      setError(message)
      toast.error('Could not save the charge policies', message)
    },
  })

  const refuse = (message: string) => {
    setError(message)
    toast.error('Could not save the charge policies', message)
  }

  /** Money, where empty is a real answer meaning "no default". */
  const readOptionalMoney = (raw: string): number | null | 'invalid' => {
    if (raw.trim() === '') return null
    const minor = parseMoneyToMinor(raw, currency)
    return minor === null || minor < 0 ? 'invalid' : minor
  }
  const readRequiredMoney = (raw: string): number | 'invalid' => {
    const minor = parseMoneyToMinor(raw.trim() === '' ? '0' : raw, currency)
    return minor === null || minor < 0 ? 'invalid' : minor
  }
  const readWhole = (raw: string, min: number, max: number): number | null | 'invalid' => {
    if (raw.trim() === '') return null
    if (!/^\d+$/.test(raw.trim())) return 'invalid'
    const parsed = Number(raw)
    return parsed < min || parsed > max ? 'invalid' : parsed
  }

  const submit = () => {
    const tolerance = readWhole(value('fuelTolerancePercent'), 0, 100)
    if (tolerance === 'invalid') return refuse(INVALID_TOLERANCE_MESSAGE)
    const perPercent = readRequiredMoney(value('fuelPerPercent'))
    if (perPercent === 'invalid') return refuse(INVALID_MONEY_MESSAGE)
    const serviceFee = readRequiredMoney(value('fuelServiceFee'))
    if (serviceFee === 'invalid') return refuse(INVALID_MONEY_MESSAGE)

    const included = readWhole(value('defaultIncludedDistance'), 0, 10_000_000)
    if (included === 'invalid') return refuse(INVALID_WHOLE_NUMBER_MESSAGE)
    const distanceRate = readOptionalMoney(value('defaultDistanceRate'))
    if (distanceRate === 'invalid') return refuse(INVALID_MONEY_MESSAGE)

    const grace = readWhole(value('lateGraceMinutes'), 0, 10_080)
    if (grace === 'invalid') return refuse(INVALID_GRACE_MESSAGE)
    const hourly = readRequiredMoney(value('lateHourly'))
    if (hourly === 'invalid') return refuse(INVALID_MONEY_MESSAGE)
    const daily = readRequiredMoney(value('lateDaily'))
    if (daily === 'invalid') return refuse(INVALID_MONEY_MESSAGE)
    const cap = readOptionalMoney(value('lateCap'))
    if (cap === 'invalid') return refuse(INVALID_MONEY_MESSAGE)

    setError(null)
    save.mutate({
      fuel_charge_method: value('fuelMethod'),
      fuel_return_rule: value('fuelReturnRule'),
      fuel_tolerance_percent: tolerance ?? 0,
      fuel_charge_per_percent_minor: perPercent,
      fuel_service_fee_minor: serviceFee,
      default_included_distance: included,
      default_distance_rate_minor: distanceRate,
      late_return_charge_method: value('lateMethod'),
      late_return_grace_minutes: grace ?? 0,
      late_return_hourly_minor: hourly,
      late_return_daily_minor: daily,
      late_return_cap_minor: cap,
      damage_charge_method: value('damageMethod'),
      damage_excess_caps_liability: value('damageExcessCaps'),
      damage_requires_evidence: value('damageRequiresEvidence'),
    } as Parameters<typeof updateOrganizationSettings>[1])
  }

  const fuelConfigured = value('fuelMethod') !== 'not_configured'
  const lateConfigured = value('lateMethod') !== 'not_configured'
  const lateUsesHours =
    value('lateMethod') === 'hourly' || value('lateMethod') === 'hourly_then_daily'
  const lateUsesDays =
    value('lateMethod') === 'daily' || value('lateMethod') === 'hourly_then_daily'
  const distanceUnit = settings?.distance_unit ?? 'km'

  return (
    <div className="space-y-5">
      <Alert tone="info" title="These decide what is calculated, not what is charged">
        A configured policy proposes a figure when the vehicle comes back. Somebody at the desk
        confirms it, adjusts it with a reason, or waives it with a reason. Excess distance is the
        one exception and still posts by itself, because an odometer reading is not a judgement.
      </Alert>

      <Card>
        <CardHeader
          title="Fuel"
          description="What to propose when a vehicle comes back with less fuel than it left with."
        />
        <CardBody className="space-y-4">
          <Field label="Fuel charge">
            <Select
              value={value('fuelMethod')}
              disabled={!canEdit}
              onChange={(event) => set('fuelMethod', event.target.value)}
              options={FUEL_METHODS.map((option) => ({ ...option }))}
            />
          </Field>

          {fuelConfigured ? (
            <>
              <Alert tone="caution" title="Fuel is measured as a percentage here">
                {FUEL_PERCENTAGE_NOTE}
              </Alert>
              <Field label="What counts as returning it fuelled">
                <Select
                  value={value('fuelReturnRule')}
                  disabled={!canEdit}
                  onChange={(event) => set('fuelReturnRule', event.target.value)}
                  options={FUEL_RETURN_RULES.map((option) => ({ ...option }))}
                />
              </Field>
              <Field
                label={`Price per percentage point short (${currency})`}
                hint="Zero means nothing is proposed, whatever the gauge says."
              >
                <Input
                  value={value('fuelPerPercent')}
                  inputMode="decimal"
                  disabled={!canEdit}
                  onChange={(event) => set('fuelPerPercent', event.target.value)}
                />
              </Field>
              <Field
                label="Points of shortfall to ignore"
                hint="A gauge is not an instrument. A shortfall inside this is not proposed at all."
              >
                <Input
                  value={value('fuelTolerancePercent')}
                  inputMode="numeric"
                  disabled={!canEdit}
                  onChange={(event) => set('fuelTolerancePercent', event.target.value)}
                />
              </Field>
              <Field
                label={`Refuelling service fee (${currency})`}
                hint="Proposed alongside the shortfall, and only when there is a shortfall to service. Refuelling is labour, so it is priced separately from the fuel."
              >
                <Input
                  value={value('fuelServiceFee')}
                  inputMode="decimal"
                  disabled={!canEdit}
                  onChange={(event) => set('fuelServiceFee', event.target.value)}
                />
              </Field>
            </>
          ) : null}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Mileage"
          description="What a new hire starts with. The excess-distance charge itself is unchanged and still posts automatically at return."
        />
        <CardBody className="space-y-4">
          <Field
            label={`Distance included by default (${distanceUnit})`}
            hint="Pre-fills a new rental; the desk can change it on any hire. Leave it empty to go on stating it per rental, which is how it works today. Rentals already agreed are never touched."
          >
            <Input
              value={value('defaultIncludedDistance')}
              inputMode="numeric"
              disabled={!canEdit}
              onChange={(event) => set('defaultIncludedDistance', event.target.value)}
            />
          </Field>
          <Field
            label={`Default price per ${distanceUnit} beyond the allowance (${currency})`}
            hint="Also only a starting figure. What is charged comes from the rate agreed on the rental itself."
          >
            <Input
              value={value('defaultDistanceRate')}
              inputMode="decimal"
              disabled={!canEdit}
              onChange={(event) => set('defaultDistanceRate', event.target.value)}
            />
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Late returns"
          description="What to propose when a vehicle comes back after the agreed time."
        />
        <CardBody className="space-y-4">
          <Field label="Late-return charge">
            <Select
              value={value('lateMethod')}
              disabled={!canEdit}
              onChange={(event) => set('lateMethod', event.target.value)}
              options={LATE_RETURN_METHODS.map((option) => ({ ...option }))}
            />
          </Field>

          {lateConfigured ? (
            <>
              <Alert tone="info" title="An extension is never charged twice">
                Lateness is measured against the return the customer last agreed to. Hours you have
                already sold as an extension are not also charged as lateness.
              </Alert>
              <Field
                label="Grace period, in minutes"
                hint="How late a return may be before anything is proposed. Up to one week, for an agency that runs a deliberately generous grace."
              >
                <Input
                  value={value('lateGraceMinutes')}
                  inputMode="numeric"
                  disabled={!canEdit}
                  onChange={(event) => set('lateGraceMinutes', event.target.value)}
                />
              </Field>
              {lateUsesHours ? (
                <Field
                  label={`Price per started hour (${currency})`}
                  hint="Part of an hour counts as an hour."
                >
                  <Input
                    value={value('lateHourly')}
                    inputMode="decimal"
                    disabled={!canEdit}
                    onChange={(event) => set('lateHourly', event.target.value)}
                  />
                </Field>
              ) : null}
              {lateUsesDays ? (
                <Field
                  label={`Price per started day (${currency})`}
                  hint={
                    value('lateMethod') === 'hourly_then_daily'
                      ? 'Whole extra days are charged at this. The remaining hours are charged hourly, but never more than one more day.'
                      : 'Part of a day counts as a day.'
                  }
                >
                  <Input
                    value={value('lateDaily')}
                    inputMode="decimal"
                    disabled={!canEdit}
                    onChange={(event) => set('lateDaily', event.target.value)}
                  />
                </Field>
              ) : null}
              <Field
                label={`Most that can be proposed (${currency})`}
                hint="Optional. Leave it empty for no ceiling."
              >
                <Input
                  value={value('lateCap')}
                  inputMode="decimal"
                  disabled={!canEdit}
                  onChange={(event) => set('lateCap', event.target.value)}
                />
              </Field>
            </>
          ) : null}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Damage"
          description="How a damage charge reaches a customer. There is no rate here, and there will not be one."
        />
        <CardBody className="space-y-4">
          <Alert tone="info" title="A repair cost is a fact about one vehicle">
            Pevvy will not calculate damage. A manager records what the assessment found against a
            specific incident, and that becomes a proposed charge somebody still has to confirm. A
            reported incident never becomes a charge on its own.
          </Alert>

          <Field label="Damage charges">
            <Select
              value={value('damageMethod')}
              disabled={!canEdit}
              onChange={(event) => set('damageMethod', event.target.value)}
              options={DAMAGE_METHODS.map((option) => ({ ...option }))}
            />
          </Field>

          {value('damageMethod') === 'assessed' ? (
            <>
              <Field
                label="An accepted protection excess caps what the customer owes"
                hint="The excess is a ceiling, never an amount owed. An assessment below it is charged at the assessment."
              >
                <Switch
                  checked={value('damageExcessCaps')}
                  disabled={!canEdit}
                  onChange={(event) => set('damageExcessCaps', event.target.checked)}
                />
              </Field>
              <Field
                label="Require evidence on the incident before damage can be charged"
                hint="An assessment is refused until a photo or document is attached to the incident."
              >
                <Switch
                  checked={value('damageRequiresEvidence')}
                  disabled={!canEdit}
                  onChange={(event) => set('damageRequiresEvidence', event.target.checked)}
                />
              </Field>
            </>
          ) : null}
        </CardBody>
      </Card>

      {error ? <Alert tone="critical">{error}</Alert> : null}

      {canEdit ? (
        <SaveBar
          isDirty={isDirty}
          isSaving={save.isPending}
          onDiscard={() => {
            setDraft({})
            setError(null)
          }}
          onSave={submit}
          saveLabel="Save charge policies"
          message="Unsaved changes to your charge policies."
        />
      ) : null}
    </div>
  )
}
