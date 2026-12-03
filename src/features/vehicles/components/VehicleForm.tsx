import { zodResolver } from '@hookform/resolvers/zod'
import { useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'

import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  Input,
  Select,
  Switch,
  Textarea,
} from '@/components/ui'
import {
  PRICING_MODELS,
  PRICING_MODEL_HINTS,
  PRICING_MODEL_LABELS,
  describePricing,
  pricingModelUses,
  suggestedPricingModel,
} from '@/features/rentals/distance-pricing'
import { useDistanceUnit } from '@/features/workspace/useOrganizationSettings'
import {
  formatMoney,
  getCurrencySymbol,
  minorToDecimalString,
  parseMoneyToMinor,
} from '@/lib/money/money'

import {
  FUEL_TYPE_OPTIONS,
  TRANSMISSION_OPTIONS,
  buildVehicleSchema,
  emptyVehicleForm,
  type VehicleFormInput,
  type VehicleFormValues,
} from '../schemas'

export interface VehicleFormProps {
  currency: string
  defaultValues?: VehicleFormInput
  submitLabel: string
  isSubmitting?: boolean
  onSubmit: (values: VehicleFormValues) => void
  onCancel: () => void
}

/**
 * The one vehicle form, used to add and to edit.
 *
 * Grouped the way an agency thinks about a car — what it is, how it is hired
 * out, and what paperwork it carries — rather than in database column order.
 * Compliance dates sit last because they are the fields most often filled in
 * later, and nothing in that section is required to save a vehicle.
 */
export function VehicleForm({
  currency,
  defaultValues,
  submitLabel,
  isSubmitting = false,
  onSubmit,
  onCancel,
}: VehicleFormProps) {
  const distanceUnit = useDistanceUnit()
  const [formError, setFormError] = useState<string | null>(null)
  const schema = useMemo(() => buildVehicleSchema(currency), [currency])

  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors },
  } = useForm<VehicleFormInput, unknown, VehicleFormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaultValues ?? emptyVehicleForm(currency),
  })

  /*
   * The pricing model drives which fields are on screen, so it is watched
   * rather than read once. Same pattern as CustomerForm's company/person
   * switch.
   */
  const pricingModel = useWatch({ control, name: 'pricingModel' }) ?? 'daily'
  const uses = pricingModelUses(pricingModel)

  const category = useWatch({ control, name: 'category' }) ?? ''
  /*
   * A SUGGESTION, offered only while adding a vehicle and only as a sentence
   * with a button. Changing a category never rewrites a model somebody chose:
   * an agency that deliberately hires its vans by the day should not find
   * that decision undone by an edit to a text field.
   */
  const suggestion = defaultValues === undefined ? suggestedPricingModel(category) : null

  /*
   * The public booking page renders a per-day rate and a total. For a vehicle
   * hired on a starting charge or by distance that is a false statement, so
   * the database refuses to publish one until the booking Edge Function can
   * say what it actually costs.
   */
  const canPublish = pricingModel === 'daily'

  const watched = useWatch({ control }) as Partial<VehicleFormInput>
  const toMinor = (value: string | undefined) =>
    value === undefined || value.trim() === '' ? 0 : (parseMoneyToMinor(value, currency) ?? 0)
  const toWhole = (value: string | undefined) =>
    value === undefined || value.trim() === '' ? 0 : Number(value.replace(/\D/g, '') || 0)

  const priceSummary = describePricing(
    {
      pricingModel,
      dailyRateMinor: toMinor(watched.dailyRate),
      baseChargeMinor: toMinor(watched.baseCharge),
      distanceRateMinor: toMinor(watched.distanceRate),
      includedDistance: toWhole(watched.includedDistance),
    },
    distanceUnit,
    (minor) => formatMoney(minor, currency),
  )

  const submit = handleSubmit(
    (values) => {
      setFormError(null)
      onSubmit(values)
    },
    () => {
      setFormError('Some fields need attention. Check the highlighted entries below.')
    },
  )

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-6" noValidate>
      {formError ? <Alert tone="critical">{formError}</Alert> : null}

      <Card>
        <CardHeader
          title="Identity"
          description="How this vehicle is identified on contracts and at the counter."
        />
        <CardBody className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Make" error={errors.make?.message} required>
              <Input autoFocus placeholder="Renault" {...register('make')} />
            </Field>

            <Field label="Model" error={errors.model?.message} required>
              <Input placeholder="Clio" {...register('model')} />
            </Field>

            <Field label="Model year" error={errors.modelYear?.message}>
              <Input inputMode="numeric" placeholder="2023" numeric {...register('modelYear')} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field
              label="Registration plate"
              error={errors.registrationPlate?.message}
              hint="Stored as typed, matched without spacing or case."
              required
            >
              <Input
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="identifier"
                {...register('registrationPlate')}
              />
            </Field>

            <Field
              label="VIN or chassis number"
              error={errors.vin?.message}
              hint="Optional. 17 characters on most modern vehicles."
            >
              <Input
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="identifier"
                {...register('vin')}
              />
            </Field>

            <Field label="Colour" error={errors.color?.message}>
              <Input placeholder="White" {...register('color')} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Category" error={errors.category?.message} hint="Economy, SUV, Van…">
              <Input {...register('category')} />
            </Field>

            <Field label="Fuel" error={errors.fuelType?.message}>
              <Select
                options={[{ value: '', label: 'Not recorded' }, ...FUEL_TYPE_OPTIONS]}
                {...register('fuelType', { setValueAs: (value: string) => value || null })}
              />
            </Field>

            <Field label="Transmission" error={errors.transmission?.message}>
              <Select
                options={[{ value: '', label: 'Not recorded' }, ...TRANSMISSION_OPTIONS]}
                {...register('transmission', { setValueAs: (value: string) => value || null })}
              />
            </Field>

            <Field label="Seats" error={errors.seats?.message}>
              <Input inputMode="numeric" numeric {...register('seats')} />
            </Field>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="How this vehicle is priced"
          description="A passenger car and a moving truck are not hired on the same terms."
        />
        <CardBody className="space-y-4">
          <Field
            label="Pricing model"
            error={errors.pricingModel?.message}
            hint={PRICING_MODEL_HINTS[pricingModel]}
            required
          >
            <Select
              {...register('pricingModel')}
              options={PRICING_MODELS.map((value) => ({
                value,
                label: PRICING_MODEL_LABELS[value],
              }))}
            />
          </Field>

          {/*
            Only the fields this model actually uses. The others are not
            disabled or greyed, they are absent: a box that does not apply is
            a question the operator should not have to decide not to answer,
            and the database refuses a stale value in it anyway.
          */}
          <div className="grid gap-4 sm:grid-cols-3">
            {uses.dailyRate ? (
              <Field
                label="Daily rate"
                error={errors.dailyRate?.message}
                hint={`Per day, in ${currency}.`}
                required
              >
                <Input
                  inputMode="decimal"
                  numeric
                  prefix={getCurrencySymbol(currency)}
                  placeholder="0"
                  {...register('dailyRate')}
                />
              </Field>
            ) : null}

            {uses.baseCharge ? (
              <Field
                label="Starting charge"
                error={errors.baseCharge?.message}
                hint="Charged once for the whole hire, however many days it runs."
                required
              >
                <Input
                  inputMode="decimal"
                  numeric
                  prefix={getCurrencySymbol(currency)}
                  placeholder="0"
                  {...register('baseCharge')}
                />
              </Field>
            ) : null}

            {uses.includedDistance ? (
              <Field
                label={
                  pricingModel === 'daily_included'
                    ? `Included each day (${distanceUnit})`
                    : `Included in the hire (${distanceUnit})`
                }
                error={errors.includedDistance?.message}
                hint={
                  pricingModel === 'daily_included'
                    ? 'Adds up across the hire: 200 a day over 2 days is 400.'
                    : 'One allowance for the whole hire, however long it runs.'
                }
              >
                <Input
                  inputMode="numeric"
                  numeric
                  suffix={distanceUnit}
                  placeholder="0"
                  {...register('includedDistance')}
                />
              </Field>
            ) : null}

            {uses.distanceRate ? (
              <Field
                label={uses.includedDistance ? 'Rate beyond the allowance' : 'Distance rate'}
                error={errors.distanceRate?.message}
                hint={`Per ${distanceUnit}, in ${currency}.`}
                required
              >
                <Input
                  inputMode="decimal"
                  numeric
                  prefix={getCurrencySymbol(currency)}
                  placeholder="0"
                  {...register('distanceRate')}
                />
              </Field>
            ) : null}
          </div>

          {/*
            What a customer will be quoted, in the words they will see it in.
            A starting charge advertised as a daily rate is the specific
            mistake this line exists to make impossible to ship unnoticed.
          */}
          <p className="text-ink-subtle text-[0.8125rem]">
            Customers will see: <span className="text-ink font-medium">{priceSummary}</span>
          </p>

          {suggestion !== null && suggestion !== pricingModel ? (
            <Alert tone="info">
              Vehicles in this category are usually hired on “{PRICING_MODEL_LABELS[suggestion]}”.{' '}
              <button
                type="button"
                className="underline underline-offset-2"
                onClick={() => setValue('pricingModel', suggestion, { shouldDirty: true })}
              >
                Use that instead
              </button>
              . This is a suggestion only — the model stays whatever you choose.
            </Alert>
          ) : null}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Condition and availability" description="Where it stands today." />
        <CardBody className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Odometer" error={errors.odometer?.message} required>
              <Input inputMode="numeric" numeric suffix={distanceUnit} {...register('odometer')} />
            </Field>

            {/*
              Status used to be edited here, and that was the bug. This form
              submits the whole row, so the field cleared whatever restriction
              the car was under every time somebody corrected a typo in its
              notes. A restriction now comes from a maintenance record or from
              the off-road action on the vehicle's own page, and the database
              refuses an edit that tries to change the column.
            */}

            <Field
              label="Show on the public booking page"
              error={errors.publicBookingEnabled?.message}
              hint={
                canPublish
                  ? 'Off unless you choose it. The page itself is switched on in Settings.'
                  : 'Not available yet for a vehicle hired by distance: the booking page can only quote a daily rate, and quoting a starting charge as one would be a false price.'
              }
            >
              {/*
               * Two switches stand between a car and a stranger: this one and
               * the agency's. Both start off, and neither implies the other --
               * an agency can prepare its page before publishing it, and can
               * take the page down without un-ticking every vehicle.
               *
               * A third thing stands between a USAGE-PRICED vehicle and that
               * page, and it is not this control: `vehicles_public_booking_
               * daily_only` refuses the write. Disabling the switch here is
               * courtesy, so nobody sets it and then reads a refusal — it is
               * not the safeguard, because a manager can reach PostgREST
               * directly and the database has to be the one saying no.
               */}
              <Switch {...register('publicBookingEnabled')} disabled={!canPublish} />
            </Field>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Compliance"
          description="Renewal dates. Leave anything you do not track blank — you will be warned as each one approaches."
        />
        <CardBody>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Insurance expires" error={errors.insuranceExpiresOn?.message}>
              <Input type="date" {...register('insuranceExpiresOn')} />
            </Field>

            <Field label="Inspection expires" error={errors.inspectionExpiresOn?.message}>
              <Input type="date" {...register('inspectionExpiresOn')} />
            </Field>

            <Field label="Registration expires" error={errors.registrationExpiresOn?.message}>
              <Input type="date" {...register('registrationExpiresOn')} />
            </Field>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Notes" description="Internal only. Never shown to customers." />
        <CardBody>
          <Field label="Notes" hideLabel error={errors.notes?.message}>
            <Textarea
              rows={3}
              placeholder="Winter tyres fitted, small dent on the rear bumper…"
              {...register('notes')}
            />
          </Field>
        </CardBody>
      </Card>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="ghost" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" isLoading={isSubmitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}

/**
 * Turns a fleet row back into form values.
 *
 * Takes `operational_status`, not `effective_status`: the form edits what the
 * agency decides about the vehicle, and occupancy is not editable.
 */
export function vehicleToFormInput(vehicle: {
  make: string
  model: string
  model_year: number | null
  registration_plate: string
  vin: string | null
  color: string | null
  category: string | null
  fuel_type: VehicleFormInput['fuelType']
  transmission: VehicleFormInput['transmission']
  seats: number | null
  odometer: number
  daily_rate_minor: number
  pricing_model?: VehicleFormInput['pricingModel']
  base_charge_minor?: number
  distance_rate_minor?: number
  included_distance?: number
  currency: string
  public_booking_enabled: boolean
  insurance_expires_on: string | null
  inspection_expires_on: string | null
  registration_expires_on: string | null
  notes: string | null
}): VehicleFormInput {
  return {
    make: vehicle.make,
    model: vehicle.model,
    modelYear: vehicle.model_year === null ? '' : String(vehicle.model_year),
    registrationPlate: vehicle.registration_plate,
    vin: vehicle.vin ?? '',
    color: vehicle.color ?? '',
    category: vehicle.category ?? '',
    fuelType: vehicle.fuel_type,
    transmission: vehicle.transmission,
    seats: vehicle.seats === null ? '' : String(vehicle.seats),
    odometer: String(vehicle.odometer),
    // Editing shows the amount the way it is stored, not a re-formatted string,
    // so saving without touching the field cannot round it.
    dailyRate: minorToDecimalString(vehicle.daily_rate_minor, vehicle.currency),
    /*
     * An existing vehicle with no model recorded is on the daily model, which
     * is what it has always been. Editing one must never quietly move it.
     */
    pricingModel: vehicle.pricing_model ?? 'daily',
    baseCharge: vehicle.base_charge_minor
      ? minorToDecimalString(vehicle.base_charge_minor, vehicle.currency)
      : '',
    distanceRate: vehicle.distance_rate_minor
      ? minorToDecimalString(vehicle.distance_rate_minor, vehicle.currency)
      : '',
    includedDistance: vehicle.included_distance ? String(vehicle.included_distance) : '',
    currency: vehicle.currency,
    publicBookingEnabled: vehicle.public_booking_enabled,
    insuranceExpiresOn: vehicle.insurance_expires_on ?? '',
    inspectionExpiresOn: vehicle.inspection_expires_on ?? '',
    registrationExpiresOn: vehicle.registration_expires_on ?? '',
    notes: vehicle.notes ?? '',
  }
}
