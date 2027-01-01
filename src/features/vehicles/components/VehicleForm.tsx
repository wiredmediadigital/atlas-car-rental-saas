import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useMemo, useState } from 'react'
import { useForm, useWatch, type FieldPath } from 'react-hook-form'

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
import { PRICING_MODEL_LABELS, describePricing } from '@/features/rentals/distance-pricing'
import { isWithdrawnPricingModel, termsFromConfiguration } from '@/features/rentals/vehicle-pricing'
import { useDistanceUnit } from '@/features/workspace/useOrganizationSettings'
import {
  formatMoney,
  getCurrencySymbol,
  minorToDecimalString,
  parseMoneyToMinor,
} from '@/lib/money/money'
import { toFieldError } from '@/lib/supabase/errors'

import type { RentalPricingModel } from '@/types/database'

import { EQUIPMENT_GROUPS, normaliseEquipment } from '../equipment'
import {
  BODY_TYPE_OPTIONS,
  DRIVETRAIN_OPTIONS,
  FUEL_TYPE_OPTIONS,
  TRANSMISSION_OPTIONS,
  buildVehicleSchema,
  emptyVehicleForm,
  type VehicleFormInput,
  type VehicleFormValues,
} from '../schemas'

/**
 * How each policy level reads in a sentence. RD-2.
 *
 * `vehicle` is still here because the map is keyed by the database's own
 * source values, but it can never be the FALLBACK: the fallback is by
 * definition what applies once this vehicle's own override is gone. The text
 * that said "inherit $750.00 from this vehicle" is RD-UAT-005-01, and it came
 * from handing the field the EFFECTIVE requirement and labelling it inherited.
 */
const DEPOSIT_SOURCE_WORDS: Record<string, string> = {
  vehicle: 'this vehicle',
  category: 'its category',
  agency: 'the agency default',
  none: 'no configured policy',
  legacy: 'a requirement recorded before deposit policies existed',
}

export interface VehicleFormProps {
  currency: string
  defaultValues?: VehicleFormInput
  /**
   * The agency's active commercial categories, for the Category field.
   *
   * Passed in rather than fetched here so the form stays a pure component:
   * a query inside it would make every screen that renders it, and every test
   * that exercises a field with nothing to do with categories, need a query
   * client and a workspace. Defaults to empty, which is a working state.
   */
  categories?: readonly { readonly id: string; readonly name: string }[]
  /**
   * The name of the category this vehicle currently carries, for LABELLING an
   * archived one that is not in `categories`. Read and never sent: the save
   * states an identifier, and the name is the database's projection of it.
   */
  currentCategoryName?: string | null
  /**
   * What this vehicle WOULD require if it set no override of its own, and
   * which level would decide that -- RD-2 section 6.4, corrected by
   * RD-UAT-005-01.
   *
   * THE FALLBACK, NOT THE EFFECTIVE REQUIREMENT. This field was previously
   * handed `rental_resolve_deposit_requirement`, which resolves the vehicle's
   * own override FIRST -- so a vehicle with a $750 override was told it would
   * inherit $750.00 from itself. `public.vehicle_deposit_policy` answers both
   * questions separately and this prop is the second one.
   *
   * Passed in for the same reason `categories` is: the form stays a pure
   * component and the page owns the query. Absent is a working state; the
   * field then offers an override without naming what it would fall back to.
   */
  depositFallback?: { readonly amountMinor: number; readonly source: string } | null
  submitLabel: string
  isSubmitting?: boolean
  /**
   * Whatever the save came back with, raw.
   *
   * UAT-002. The page used to render this itself as a sentence at the top,
   * which is the right place for "your subscription has lapsed" and the wrong
   * place for "that distance rate is missing". The form is the only thing that
   * knows which box a refusal is about, so it is given the refusal rather than
   * a message, and decides.
   */
  submitError?: unknown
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
  categories = [],
  currentCategoryName = null,
  depositFallback = null,
  submitLabel,
  isSubmitting = false,
  submitError,
  onSubmit,
  onCancel,
}: VehicleFormProps) {
  const distanceUnit = useDistanceUnit()
  const [formError, setFormError] = useState<string | null>(null)
  const schema = useMemo(() => buildVehicleSchema(currency), [currency])

  /*
   * The agency's categories, PASSED IN rather than fetched here.
   *
   * The form is a pure component everywhere else in this file, and a query
   * inside it would make every screen that renders it -- and every test that
   * exercises a field with nothing to do with categories -- need a query
   * client and a workspace. The pages that own the data fetch it.
   *
   * An empty list is a working state, not a failure: the field still offers
   * Uncategorized and whatever this vehicle already carries, so a lookup that
   * was unavailable can never silently drop a vehicle's class.
   */
  const currentCategoryId = defaultValues?.categoryId ?? ''
  const categoryOptions = useMemo(() => {
    /*
     * KEYED BY IDENTIFIER, not by name. The option's value is what the save
     * sends, and `category_id` is the authoritative relationship: a form that
     * sent only a name left the identifier untouched, and the mirror trigger
     * wrote the old name straight back over the new one -- the reassignment
     * defect owner UAT found on DEMO-017.
     */
    const options = categories.map((category) => ({
      value: category.id,
      label: category.name,
    }))
    // An archived category this vehicle still carries stays selectable, so an
    // edit about the odometer cannot quietly reclassify the car. Matched on
    // the identifier, because a retired category can share a name with an
    // active one -- the unique index excludes archived rows precisely so a
    // name can be reused after it has been retired.
    if (currentCategoryId !== '' && !options.some((o) => o.value === currentCategoryId)) {
      options.push({
        value: currentCategoryId,
        label: `${currentCategoryName ?? 'Current category'} (archived)`,
      })
    }
    return options
  }, [categories, currentCategoryId, currentCategoryName])

  const {
    register,
    handleSubmit,
    control,
    getValues,
    setValue,
    setFocus,
    formState: { errors },
  } = useForm<VehicleFormInput, unknown, VehicleFormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaultValues ?? emptyVehicleForm(currency),
  })

  /*
   * UAT-002: a refusal from the server lands on its field.
   *
   * Derived during render rather than pushed into form state by an effect.
   * `setError` in an effect would work and was the first attempt, but it is a
   * second copy of the message with its own lifetime — and the original defect
   * in this feature was five fields with five lifetimes. The refusal has one
   * home, the prop, and the screen reads it.
   *
   * A refusal the server could not attribute to a field — a lapsed
   * subscription, a permission — stays a banner, because marking an arbitrary
   * box for it would be a confident lie about where to look.
   */
  const serverError = useMemo(
    () => (submitError === undefined || submitError === null ? null : toFieldError(submitError)),
    [submitError],
  )
  const serverField =
    serverError?.field !== undefined && serverError.field in emptyVehicleForm(currency)
      ? (serverError.field as FieldPath<VehicleFormInput>)
      : null

  /** A field's message: what the form found, or what the server said about it. */
  const fieldError = (name: keyof VehicleFormInput): string | undefined =>
    errors[name]?.message ?? (serverField === name ? serverError?.message : undefined)

  /*
   * Put the cursor in the box the database was talking about. This is what an
   * effect is for — updating something outside React, in this case the
   * document's focus — and it sets no state.
   */
  useEffect(() => {
    if (serverField !== null) setFocus(serverField)
  }, [serverField, setFocus])

  /*
   * THE DISTANCE POLICY, watched because it decides what is on screen.
   *
   * There is no pricing-model control any more. An agency answers "is
   * distance unlimited?" and, if not, "how much a day is included and what
   * does the rest cost" — and the stored model is derived from the answers.
   */
  const unlimitedDistance = useWatch({ control, name: 'unlimitedDistance' }) ?? true

  /*
   * A vehicle still carried on one of the withdrawn starting-charge models.
   * Its terms are shown and not edited until somebody converts it on purpose.
   */
  const legacyModel = useWatch({ control, name: 'legacyPricingModel' }) ?? null
  const isLegacyPricing = legacyModel !== null && isWithdrawnPricingModel(legacyModel)

  const watched = useWatch({ control }) as Partial<VehicleFormInput>
  const toMinor = (value: string | undefined) =>
    value === undefined || value.trim() === '' ? 0 : (parseMoneyToMinor(value, currency) ?? 0)
  const toWhole = (value: string | undefined) =>
    value === undefined || value.trim() === '' ? 0 : Number(value.replace(/\D/g, '') || 0)

  /*
   * What a customer will be told, from the same function the booking page and
   * the rental wizard use. One sentence, one implementation: a preview that
   * agreed with nothing else would be worse than no preview.
   */
  /*
   * RD-2, corrected by RD-UAT-005-01. What the deposit box would fall back
   * to, said in words, so an agency can see the effect of clearing it.
   *
   * THE SENTENCE DEPENDS ON WHETHER THERE IS AN OVERRIDE, because the two
   * states raise different questions. An empty box asks "what will apply if I
   * leave this alone"; a filled one asks "what happens if I take this out".
   * The old text asked the first question in both states and answered it with
   * the effective requirement, which is how a vehicle came to be told it
   * inherits from itself.
   */
  const depositOverrideValue = (watched.depositOverride ?? '').trim()
  const hasDepositOverride = depositOverrideValue !== ''
  const depositFallbackWords = depositFallback
    ? `${formatMoney(depositFallback.amountMinor, currency)} from ${
        DEPOSIT_SOURCE_WORDS[depositFallback.source] ?? 'the applicable policy'
      }`
    : null
  const depositOverridePlaceholder = depositFallback
    ? minorToDecimalString(depositFallback.amountMinor, currency)
    : 'Inherit'
  /*
   * "Enter 0" is only said where it is news. Once the box holds a figure the
   * reader has already made that choice, and the sentence that matters is
   * what taking it out would do.
   */
  const depositPolicyHint = hasDepositOverride
    ? depositFallbackWords === null
      ? 'This deposit is set on the vehicle itself, above its category and the agency default. Clear the vehicle override to go back to inheriting.'
      : `This deposit is set on the vehicle itself, above its category and the agency default. Clear the vehicle override to inherit ${depositFallbackWords}.`
    : depositFallbackWords === null
      ? `Leave empty to inherit the category or agency policy. Enter 0 to require no deposit on this vehicle, which is not the same as leaving it empty. Amounts are in ${currency}.`
      : `Leave empty to inherit ${depositFallbackWords}. Enter 0 to require no deposit on this vehicle, which is not the same as leaving it empty.`

  const priceSummary = describePricing(
    isLegacyPricing
      ? {
          pricingModel: legacyModel,
          dailyRateMinor: toMinor(watched.dailyRate),
          baseChargeMinor: toMinor(watched.legacyBaseCharge),
          distanceRateMinor: toMinor(watched.excessRate),
          includedDistance: toWhole(watched.includedPerDay),
        }
      : termsFromConfiguration({
          dailyRateMinor: toMinor(watched.dailyRate),
          unlimitedDistance: watched.unlimitedDistance ?? true,
          includedPerDay: toWhole(watched.includedPerDay),
          excessRateMinor: toMinor(watched.excessRate),
        }),
    distanceUnit,
    (minor) => formatMoney(minor, currency),
  )

  /*
   * Converting a withdrawn arrangement, deliberately and once.
   *
   * The starting charge is dropped and the daily rate becomes the price — the
   * distance terms it already had are kept, because those are the part the
   * simplified architecture still expresses. The agency reviews the result
   * and saves it; nothing is written until they do.
   */
  const convertLegacyPricing = () => {
    // Read through `getValues`, not the watched snapshot: a click handler acts
    // on what is in the form now, and a render-time copy can be a step behind.
    const values = getValues()
    /*
     * The distance terms it already had are KEPT; only the starting charge
     * goes. Deliberately not routed through `configurationFromTerms` with a
     * `daily` model: that normalises distance away, which would silently
     * discard the very terms this is meant to preserve.
     */
    setValue('legacyPricingModel', null, { shouldDirty: true })
    setValue('legacyBaseCharge', '', { shouldDirty: true })
    setValue('unlimitedDistance', toMinor(values.excessRate) === 0, { shouldDirty: true })
  }

  const submit = handleSubmit(
    (values) => {
      setFormError(null)
      onSubmit(values)
    },
    () => {
      setFormError('Some fields need attention. Check the highlighted entries below.')
    },
  )

  /*
   * One banner, and only for what is not about a box: the form's own "some
   * fields need attention", or a refusal the server could not attribute.
   */
  const banner = serverError !== null && serverField === null ? serverError.message : formError

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-6" noValidate>
      {banner !== null ? <Alert tone="critical">{banner}</Alert> : null}

      <Card>
        <CardHeader
          title="Identity"
          description="How this vehicle is identified on contracts and at the counter."
        />
        <CardBody className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Make" error={fieldError('make')} required>
              <Input autoFocus placeholder="Renault" {...register('make')} />
            </Field>

            <Field label="Model" error={fieldError('model')} required>
              <Input placeholder="Clio" {...register('model')} />
            </Field>

            <Field label="Model year" error={fieldError('modelYear')}>
              <Input inputMode="numeric" placeholder="2023" numeric {...register('modelYear')} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field
              label="Registration plate"
              error={fieldError('registrationPlate')}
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
              error={fieldError('vin')}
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

            <Field label="Colour" error={fieldError('color')}>
              <Input placeholder="White" {...register('color')} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/*
              THE AGENCY'S OWN COMMERCIAL CLASS, now chosen from the agency's
              own list rather than typed.

              It used to be free text, which is how one fleet ended up with
              "SUV" and "Suv" and a composition report that counted them as
              two classes. The categories are managed in Fleet → Categories;
              this field picks one of them, and the empty option is
              Uncategorized, which is a real state and not a gap to be filled.

              THE FIELD CARRIES THE CATEGORY'S IDENTIFIER, not its name.

              It carried the name until owner UAT found that reassigning
              DEMO-017 from SUV to Premium SUV saved and then reverted: the
              save stated new text and left `category_id` untouched, and the
              mirror trigger, finding an identifier it had no reason to think
              stale, wrote the old name back over the new one. `category_id`
              is the authoritative relationship and is now what this field
              selects and what `toRow` sends.

              The CSV import still carries a name and nothing else, and still
              converges on one record per class, because the database still
              resolves stated text when no identifier is given.

              Body type, fuel, transmission, seats and drivetrain remain
              separate fields: they describe the vehicle, not what it is sold
              as.
            */}
            <Field
              label="Category"
              error={fieldError('categoryId') ?? fieldError('category')}
              hint={
                categoryOptions.length === 0
                  ? 'No categories yet. Add them in Fleet, Categories.'
                  : 'Your own commercial class. Leave it blank for Uncategorized.'
              }
            >
              <Select
                options={[{ value: '', label: 'Uncategorized' }, ...categoryOptions]}
                {...register('categoryId')}
              />
            </Field>

            <Field label="Fuel" error={fieldError('fuelType')}>
              <Select
                options={[{ value: '', label: 'Not recorded' }, ...FUEL_TYPE_OPTIONS]}
                {...register('fuelType', { setValueAs: (value: string) => value || null })}
              />
            </Field>

            <Field label="Transmission" error={fieldError('transmission')}>
              <Select
                options={[{ value: '', label: 'Not recorded' }, ...TRANSMISSION_OPTIONS]}
                {...register('transmission', { setValueAs: (value: string) => value || null })}
              />
            </Field>

            <Field label="Seats" error={fieldError('seats')}>
              <Input inputMode="numeric" numeric {...register('seats')} />
            </Field>

            {/*
              Doors. The column and its public booking card have existed since
              the fleet shipped; only the staff form could not set it, so an
              agency's own number came from the importer or from nowhere.
            */}
            <Field label="Doors" error={fieldError('doors')}>
              <Input inputMode="numeric" numeric {...register('doors')} />
            </Field>

            {/*
              Body type, drivetrain and luggage: three structured facts the
              product could not record before, every one of them optional. A
              vehicle added years ago opens, edits and saves without any of
              them, which is the whole reason none is required -- an agency is
              not going to be stopped from fixing a plate until it has
              classified four hundred cars.

              "Not recorded" is a real option on both selects rather than a
              placeholder: choosing it is how somebody takes a value back off a
              vehicle they had classified wrongly.
            */}
            <Field label="Body type" error={fieldError('bodyType')}>
              <Select
                options={[{ value: '', label: 'Not recorded' }, ...BODY_TYPE_OPTIONS]}
                {...register('bodyType', { setValueAs: (value: string) => value || null })}
              />
            </Field>

            <Field label="Drivetrain" error={fieldError('drivetrain')}>
              <Select
                options={[{ value: '', label: 'Not recorded' }, ...DRIVETRAIN_OPTIONS]}
                {...register('drivetrain', { setValueAs: (value: string) => value || null })}
              />
            </Field>

            <Field
              label="Luggage capacity"
              error={fieldError('luggageCapacity')}
              hint="Number of bags. 0 is a real answer."
            >
              <Input inputMode="numeric" numeric suffix="bags" {...register('luggageCapacity')} />
            </Field>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Equipment & features"
          description="What is fitted to this vehicle. Tick what it has; leave the rest."
        />
        <CardBody>
          {/*
            A COMPACT GRID OF CHECKBOXES, grouped the way somebody walking round
            a car would look for things, and nothing more. There is no price
            beside any of these and there never will be: equipment is bolted to
            the vehicle, travels with it, and cannot be declined or returned.
            The things that ARE charged for -- a satnav handed over at the
            counter, a child seat -- are optional products, have their own
            module and their own tax treatment, and are not configured here.

            One fieldset per group with a real <legend>, so a screen reader
            announces "Comfort and convenience, Heated seats, checkbox" rather
            than seventeen unrelated checkboxes in a row. Each box is a plain
            <input type="checkbox"> sharing one field name, which is how
            react-hook-form collects a set of values rather than a boolean.
          */}
          <div className="space-y-5">
            {EQUIPMENT_GROUPS.map((group) => (
              <fieldset key={group.key} className="min-w-0">
                <legend className="text-ink mb-2 text-[0.8125rem] font-medium">
                  {group.title}
                </legend>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {group.features.map((feature) => (
                    <label
                      key={feature.value}
                      className="border-line-strong bg-surface hover:border-ink-subtle flex min-w-0 cursor-pointer items-center gap-2.5 rounded-md border px-3 py-2 transition-colors"
                    >
                      <input
                        type="checkbox"
                        value={feature.value}
                        className="accent-brand-700 size-3.5 shrink-0"
                        {...register('equipment')}
                      />
                      <feature.icon
                        className="text-ink-subtle size-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 text-[0.8125rem] break-words">{feature.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="How this vehicle is priced"
          description="A rate for each day, and what happens to the distance driven."
        />
        <CardBody className="space-y-4">
          {/*
            A vehicle carried on a withdrawn arrangement.
            Shown, explained and left alone. Converting it is one deliberate
            action that the agency then reviews and saves — the alternative,
            quietly rewriting agreed terms on the next unrelated edit, is the
            exact failure that lost these vehicles' configurations in the
            first place.
          */}
          {isLegacyPricing ? (
            <Alert
              tone="caution"
              title="This vehicle is on a pricing arrangement that has been withdrawn"
              actions={
                <Button size="sm" variant="secondary" onClick={convertLegacyPricing}>
                  Move it to a daily rate
                </Button>
              }
            >
              It is hired on “{PRICING_MODEL_LABELS[legacyModel]}”, which new vehicles can no longer
              be given. Its terms are kept exactly as agreed and are not editable here. Moving it to
              a daily rate drops the starting charge and keeps the distance terms; nothing changes
              until you save.
            </Alert>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-3">
            <Field
              label="Daily rate"
              error={fieldError('dailyRate')}
              hint={`Charged for every day of the hire, in ${currency}. A started day is charged in full.`}
              required
            >
              <Input
                inputMode="decimal"
                numeric
                disabled={isLegacyPricing}
                prefix={getCurrencySymbol(currency)}
                placeholder="0"
                {...register('dailyRate')}
              />
            </Field>

            {/*
              RD-2, section 6.4. An optional override that sits ABOVE this
              vehicle's category and the agency default.

              EMPTY MEANS INHERIT AND DOES NOT MEAN ZERO. The placeholder says
              what would be inherited, so the box can be left alone with the
              effect visible; typing 0 is a different statement and requires no
              deposit at all. The schema keeps the two apart and so must this
              field -- a `value={... ?? 0}` here would silently turn every
              inheriting vehicle into a zero-deposit one on its next save.

              THE BOX IS SEEDED FROM THE STORED OVERRIDE, never from the
              effective requirement and never from the placeholder.
              `vehicleToFormInput` does that, and it now REQUIRES the column
              rather than accepting a row without it -- RD-UAT-005-03, where
              the read model did not return `deposit_minor` and every save
              wrote the resulting blank back over a configured $750.
            */}
            <Field
              label="Security deposit override"
              error={fieldError('depositOverride')}
              hint={depositPolicyHint}
            >
              <div className="flex items-start gap-2">
                <Input
                  className="flex-1"
                  inputMode="decimal"
                  numeric
                  prefix={getCurrencySymbol(currency)}
                  placeholder={depositOverridePlaceholder}
                  {...register('depositOverride')}
                />
                {/*
                  An EXPLICIT way to go back to inheriting -- section 4.3.
                  Emptying the box by hand does the same thing, but "delete
                  the characters" is not an instruction anybody should have to
                  infer when the alternative reading is "this vehicle requires
                  nothing". Shown only when there is something to clear.
                */}
                {hasDepositOverride ? (
                  <Button
                    variant="ghost"
                    onClick={() =>
                      setValue('depositOverride', '', {
                        shouldDirty: true,
                        shouldValidate: true,
                      })
                    }
                  >
                    Clear
                  </Button>
                ) : null}
              </div>
            </Field>
          </div>

          {!isLegacyPricing ? (
            <>
              <Field
                label="Distance is unlimited"
                error={fieldError('unlimitedDistance')}
                hint={
                  unlimitedDistance
                    ? 'The daily rate is the whole price. However far it is driven, there is nothing more to pay.'
                    : `Distance is charged. Set how much is included each day — leave it at 0 to charge every ${distanceUnit}.`
                }
              >
                <Switch {...register('unlimitedDistance')} />
              </Field>

              {/*
                Absent rather than greyed when distance is unlimited: a box
                that cannot apply is a question nobody should have to decide
                not to answer, and a stale figure left in one is what the
                shape constraint refuses.
              */}
              {!unlimitedDistance ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label={`Included each day (${distanceUnit})`}
                    error={fieldError('includedPerDay')}
                    hint={`Accumulates over the hire: 200 a day over 3 days is 600. Leave it at 0 to charge every ${distanceUnit}.`}
                  >
                    <Input
                      inputMode="numeric"
                      numeric
                      suffix={distanceUnit}
                      placeholder="0"
                      {...register('includedPerDay')}
                    />
                  </Field>

                  <Field
                    label={`Charge for each additional ${distanceUnit}`}
                    error={fieldError('excessRate')}
                    hint={`Charged on the distance beyond the allowance, in ${currency}.`}
                    required
                  >
                    <Input
                      inputMode="decimal"
                      numeric
                      prefix={getCurrencySymbol(currency)}
                      placeholder="0"
                      {...register('excessRate')}
                    />
                  </Field>
                </div>
              ) : null}
            </>
          ) : null}

          {/*
            What a customer will be quoted, in the words they will see it in,
            from the same function the booking page and the rental wizard use.
            A $30 vehicle quoted at nothing is the defect this line is here to
            make impossible to ship unnoticed.
          */}
          <p className="text-ink-subtle text-[0.8125rem]">
            Customers will see: <span className="text-ink font-medium">{priceSummary}</span>
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Condition and availability" description="Where it stands today." />
        <CardBody className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Odometer" error={fieldError('odometer')} required>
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
              error={fieldError('publicBookingEnabled')}
              hint="Off unless you choose it. The page itself is switched on in Settings, and it quotes whatever terms this vehicle is on."
            >
              {/*
               * Two switches stand between a car and a stranger: this one and
               * the agency's. Both start off, and neither implies the other --
               * an agency can prepare its page before publishing it, and can
               * take the page down without un-ticking every vehicle.
               *
               * This control USED to be disabled for anything but a plain
               * daily hire, because the booking page could only quote a day
               * rate. `20261203100500` taught it every arrangement and
               * `20261203100600` dropped `vehicles_public_booking_daily_only`
               * — the restriction here outlived the reason for it, and an
               * agency hiring its vans by distance could not publish them
               * although the page had been able to quote them for days. What
               * remains is the rule that a published vehicle needs a price,
               * which the schema puts on the daily rate.
               */}
              <Switch {...register('publicBookingEnabled')} />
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
            <Field label="Insurance expires" error={fieldError('insuranceExpiresOn')}>
              <Input type="date" {...register('insuranceExpiresOn')} />
            </Field>

            <Field label="Inspection expires" error={fieldError('inspectionExpiresOn')}>
              <Input type="date" {...register('inspectionExpiresOn')} />
            </Field>

            <Field label="Registration expires" error={fieldError('registrationExpiresOn')}>
              <Input type="date" {...register('registrationExpiresOn')} />
            </Field>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Notes" description="Internal only. Never shown to customers." />
        <CardBody>
          <Field label="Notes" hideLabel error={fieldError('notes')}>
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
  /*
   * REQUIRED, NOT OPTIONAL, and that is the whole of RD-UAT-005-03.
   *
   * It was optional, "so existing callers that predate the column still
   * compile" -- and the caller that predated the column was the only one
   * there is. `public.vehicles` gained `deposit_minor` in 20270216100000;
   * `public.vehicle_fleet`, last rebuilt six days earlier, did not project
   * it; `fetchVehicle` selects `*` from that view. So the row arrived without
   * the key, the optional type accepted it, `undefined` seeded the box empty,
   * the schema read empty as "inherit", and the next save wrote null over a
   * configured $750 override. The owner cleared nothing.
   *
   * A required key makes the compiler refuse a row that cannot carry it,
   * which is the same guard `doors`, `body_type` and `category_id` carry and
   * for the same reason. 20270222100000 projects the column;
   * `supabase/tests/view-contract.test.ts` holds the other half.
   */
  deposit_minor: number | null
  make: string
  model: string
  model_year: number | null
  registration_plate: string
  vin: string | null
  color: string | null
  /*
   * Required, not optional. `category_id` is the authoritative relationship
   * and the Category field now selects it; an optional key here would let a
   * row that does not carry it compile, open the field on Uncategorized and
   * save that over a real assignment on an edit about something else -- the
   * same failure mode `doors` and the specification columns are required for.
   * `public.vehicle_fleet` has projected it since 20270210100000.
   */
  category_id: string | null
  /** The mirror, still read: it is what labels an archived category. */
  category: string | null
  fuel_type: VehicleFormInput['fuelType']
  transmission: VehicleFormInput['transmission']
  seats: number | null
  /*
   * Required, not optional, and deliberately so. An optional key here would
   * let a row that does not carry `doors` -- the shape `public.vehicle_fleet`
   * returned before 20261226100000 -- compile, reopen the form blank and save
   * the blank over a real value. The compiler refusing such a row is the
   * guard; see `supabase/tests/view-contract.test.ts` for the other half.
   */
  doors: number | null
  /*
   * Required for the same reason `doors` is, and it is not a style choice: an
   * optional key here lets a row that does not carry the column compile, open
   * the field blank, and save the blank over a real value on an edit about
   * something else. 20261227100000 projects all four from
   * `public.vehicle_fleet` in the same migration that creates them, and
   * `supabase/tests/view-contract.test.ts` holds the other half of the guard.
   */
  body_type: VehicleFormInput['bodyType']
  drivetrain: VehicleFormInput['drivetrain']
  luggage_capacity: number | null
  vehicle_equipment: readonly string[]
  odometer: number
  daily_rate_minor: number
  pricing_model?: RentalPricingModel | null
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
    categoryId: vehicle.category_id ?? '',
    /*
     * DELIBERATELY NOT SEEDED from the vehicle's mirror.
     *
     * The form selects an identifier; the name is a projection of it. Seeding
     * the name here would mean every save shipped the name the form was
     * OPENED with beside the identifier the reader chose — the contradiction
     * that reverted DEMO-017 from Premium SUV to SUV. The CSV import builds
     * these values itself and still carries a name; a form save never does.
     * The archived category's label comes from `currentCategoryName`, which
     * is read and never sent.
     */
    category: '',
    fuelType: vehicle.fuel_type,
    transmission: vehicle.transmission,
    seats: vehicle.seats === null ? '' : String(vehicle.seats),
    doors: vehicle.doors === null ? '' : String(vehicle.doors),
    bodyType: vehicle.body_type,
    drivetrain: vehicle.drivetrain,
    /*
     * `=== null` rather than a falsy test, deliberately. A recorded 0 -- a
     * roadster that carries nothing -- is a fact somebody entered, and
     * `vehicle.luggage_capacity ? ... : ''` would quietly turn it back into a
     * blank meaning "nobody has said" on the next save.
     */
    luggageCapacity: vehicle.luggage_capacity === null ? '' : String(vehicle.luggage_capacity),
    /*
     * Values this build does not know are dropped rather than carried through
     * invisibly: a checkbox group can only round-trip what it can render, so
     * normalising here is the honest version of what the form would do anyway.
     */
    equipment: normaliseEquipment(vehicle.vehicle_equipment ?? []),
    odometer: String(vehicle.odometer),
    // Editing shows the amount the way it is stored, not a re-formatted string,
    // so saving without touching the field cannot round it.
    dailyRate: minorToDecimalString(vehicle.daily_rate_minor, vehicle.currency),
    /*
     * RD-2. Seeded from the stored override so an unrelated edit cannot clear
     * it. Without this line the field would open empty on every edit, the
     * schema would read empty as "inherit", and saving a changed odometer
     * would silently drop a configured deposit.
     *
     * null stays EMPTY, and 0 becomes "0". That difference is the feature.
     */
    depositOverride:
      vehicle.deposit_minor === null || vehicle.deposit_minor === undefined
        ? ''
        : minorToDecimalString(vehicle.deposit_minor, vehicle.currency),
    /*
     * THE DISTANCE POLICY, read back from the stored columns.
     *
     * UAT-001 lived in the line this replaces: `vehicle.pricing_model ??
     * 'daily'`. `public.vehicle_fleet` did not return the column, so a
     * configured vehicle reopened as a plain daily hire with its distance
     * fields blank, and saving wrote the blanks back over real terms. The view
     * now returns it (20261205100000), asserted in
     * `supabase/tests/view-contract.test.ts` — and the `??` is gone, because a
     * missing column must never again be indistinguishable from an answer.
     *
     * A row that still arrives without one is treated as unlimited distance
     * and says so on the screen, rather than quietly inventing a charge.
     */
    unlimitedDistance: (vehicle.distance_rate_minor ?? 0) === 0,
    includedPerDay: vehicle.included_distance ? String(vehicle.included_distance) : '',
    excessRate: vehicle.distance_rate_minor
      ? minorToDecimalString(vehicle.distance_rate_minor, vehicle.currency)
      : '',
    /*
     * Only a withdrawn arrangement is carried; every other vehicle's model is
     * derived from the policy above, so carrying it would be a second source
     * of the same truth.
     */
    legacyPricingModel:
      vehicle.pricing_model !== undefined &&
      vehicle.pricing_model !== null &&
      isWithdrawnPricingModel(vehicle.pricing_model)
        ? vehicle.pricing_model
        : null,
    legacyBaseCharge: vehicle.base_charge_minor
      ? minorToDecimalString(vehicle.base_charge_minor, vehicle.currency)
      : '',
    currency: vehicle.currency,
    publicBookingEnabled: vehicle.public_booking_enabled,
    insuranceExpiresOn: vehicle.insurance_expires_on ?? '',
    inspectionExpiresOn: vehicle.inspection_expires_on ?? '',
    registrationExpiresOn: vehicle.registration_expires_on ?? '',
    notes: vehicle.notes ?? '',
  }
}
