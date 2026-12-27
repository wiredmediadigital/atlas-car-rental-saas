import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { useEffect, useMemo, type ReactNode } from 'react'
import { useForm, useWatch } from 'react-hook-form'

import { Alert, Card, CardBody, CardHeader, Field, Input, SaveBar, Select } from '@/components/ui'
import { useToast } from '@/components/ui'
import { updateOrganization } from '@/features/workspace/api'
import { useOrganization, useWorkspace } from '@/features/workspace/workspace-context'
import { listTimeZones } from '@/lib/datetime/timezone'
import { SUPPORTED_LOCALES, listCountries, listCurrencies } from '@/lib/i18n/regions'
import { toErrorMessage } from '@/lib/supabase/errors'

import { type SectionId } from '../sections'
import { type AgencySettingsInput, agencySettingsSchema } from '../schemas'
import { SettingsSection } from './SettingsSection'

/** Which section a field belongs to, so the rail can mark what is unsaved. */
const REGIONAL_FIELDS = ['defaultCurrency', 'timeZone', 'locale'] as const

function isRegional(key: string): boolean {
  return (REGIONAL_FIELDS as readonly string[]).includes(key)
}

export interface AgencyProfileFormProps {
  canEdit: boolean
  activeSection: SectionId
  /** Moves the page to a section, used when a rejected field is on another one. */
  onSelectSection: (id: SectionId) => void
  /** Lets Settings mark either section as holding unsaved edits. */
  onDirtyChange: (id: SectionId, isDirty: boolean) => void
  /** Surfaced by the page above the rail, where it is visible from any section. */
  onErrorChange: (message: string | null) => void
  /**
   * Rendered at the foot of the Regional section.
   *
   * Regional holds two tables: currency, time zone and language are columns of
   * `organizations` and save with this form, while distance unit and week start
   * are `organization_settings` and save on their own. A section is one heading
   * and one DOM id, so the second card is passed in here rather than mounted as
   * a second section with the same id.
   */
  regionalExtra?: ReactNode
}

/**
 * The agency's own details and its regional defaults.
 *
 * One form across General and Regional: they are one row in one table, and
 * splitting the save would mean two round trips to change a currency and an
 * address. The two sections are presented separately because nobody scans a
 * thousand pixels of unrelated fields, but they save together.
 */
export function AgencyProfileForm({
  canEdit,
  activeSection,
  onSelectSection,
  onDirtyChange,
  onErrorChange,
  regionalExtra,
}: AgencyProfileFormProps) {
  const organization = useOrganization()
  const { refresh } = useWorkspace()
  const toast = useToast()

  const countries = useMemo(() => listCountries(organization.locale), [organization.locale])
  const currencies = useMemo(() => listCurrencies(organization.locale), [organization.locale])
  const timeZones = useMemo(
    () => listTimeZones().map((zone) => ({ value: zone, label: zone.replace(/_/g, ' ') })),
    [],
  )

  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty, dirtyFields },
  } = useForm<AgencySettingsInput>({
    resolver: zodResolver(agencySettingsSchema),
    defaultValues: {
      name: organization.name,
      legalName: organization.legal_name ?? '',
      taxIdentifier: organization.tax_identifier ?? '',
      email: organization.email ?? '',
      phone: organization.phone ?? '',
      website: organization.website ?? '',
      addressLine1: organization.address_line1 ?? '',
      addressLine2: organization.address_line2 ?? '',
      city: organization.city ?? '',
      region: organization.region ?? '',
      postalCode: organization.postal_code ?? '',
      countryCode: organization.country_code ?? '',
      defaultCurrency: organization.default_currency,
      timeZone: organization.time_zone,
      locale: organization.locale,
    },
  })

  const mutation = useMutation({
    mutationFn: async (values: AgencySettingsInput) => {
      const parsed = agencySettingsSchema.parse(values)
      return updateOrganization(organization.id, {
        name: parsed.name,
        legal_name: parsed.legalName,
        tax_identifier: parsed.taxIdentifier,
        email: parsed.email,
        phone: parsed.phone,
        website: parsed.website,
        address_line1: parsed.addressLine1,
        address_line2: parsed.addressLine2,
        city: parsed.city,
        region: parsed.region,
        postal_code: parsed.postalCode,
        country_code: parsed.countryCode,
        default_currency: parsed.defaultCurrency,
        time_zone: parsed.timeZone,
        locale: parsed.locale,
      })
    },
    onSuccess: async (updated) => {
      onErrorChange(null)
      await refresh()
      // Re-baseline the form so `isDirty` reflects the saved state.
      reset({
        name: updated.name,
        legalName: updated.legal_name ?? '',
        taxIdentifier: updated.tax_identifier ?? '',
        email: updated.email ?? '',
        phone: updated.phone ?? '',
        website: updated.website ?? '',
        addressLine1: updated.address_line1 ?? '',
        addressLine2: updated.address_line2 ?? '',
        city: updated.city ?? '',
        region: updated.region ?? '',
        postalCode: updated.postal_code ?? '',
        countryCode: updated.country_code ?? '',
        defaultCurrency: updated.default_currency,
        timeZone: updated.time_zone,
        locale: updated.locale,
      })
      toast.success('Settings saved')
    },
    onError: (error: unknown) => {
      onErrorChange(toErrorMessage(error))
    },
  })

  const onSubmit = handleSubmit(
    (values) => {
      onErrorChange(null)
      mutation.mutate(values)
    },
    (invalid) => {
      /*
       * A rejected field can be in the section the reader is not looking at.
       *
       * The agency form spans General and Regional, so clearing the agency name
       * and then saving from Regional made the Save button do nothing at all:
       * the message was rendered, correctly, inside a section that was hidden.
       * Silence is the one answer a save button must never give — so the page
       * moves to whichever section is holding the problem.
       */
      const firstInvalidKey = Object.keys(invalid)[0]
      if (firstInvalidKey === undefined) return
      const target: SectionId = isRegional(firstInvalidKey) ? 'regional' : 'general'
      if (target !== activeSection) onSelectSection(target)
    },
  )

  const selectedCurrency = useWatch({ control, name: 'defaultCurrency' })
  const currencyChanged = selectedCurrency !== organization.default_currency
  const isBusy = isSubmitting || mutation.isPending

  // The agency form spans two sections, so "unsaved" has to be attributed to
  // the section the edit was actually made in.
  const dirtyKeys = Object.entries(dirtyFields)
    .filter(([, value]) => Boolean(value))
    .map(([key]) => key)
  const isRegionalDirty = dirtyKeys.some(isRegional)
  const isGeneralDirty = dirtyKeys.some((key) => !isRegional(key))

  useEffect(() => {
    onDirtyChange('general', isGeneralDirty)
  }, [isGeneralDirty, onDirtyChange])

  useEffect(() => {
    onDirtyChange('regional', isRegionalDirty)
  }, [isRegionalDirty, onDirtyChange])

  const saveBar = canEdit ? (
    <SaveBar
      isDirty={isDirty}
      isSaving={isBusy}
      onDiscard={() => reset()}
      onSave={() => void onSubmit()}
      message="Unsaved changes to your agency settings."
    />
  ) : null

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate>
      <SettingsSection
        id="general"
        isActive={activeSection === 'general'}
        title="General"
        description="Who the agency is on the paperwork it issues."
      >
        <Card>
          <CardHeader
            title="Agency details"
            description="Used across the workspace and on the documents you issue."
          />
          <CardBody className="space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Agency name" error={errors.name?.message} required>
                <Input disabled={!canEdit} {...register('name')} />
              </Field>

              <Field
                label="Registered legal name"
                error={errors.legalName?.message}
                hint="If it differs from the trading name."
              >
                <Input disabled={!canEdit} {...register('legalName')} />
              </Field>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Tax identifier" error={errors.taxIdentifier?.message}>
                <Input disabled={!canEdit} {...register('taxIdentifier')} />
              </Field>

              <Field label="Email" error={errors.email?.message}>
                <Input type="email" disabled={!canEdit} {...register('email')} />
              </Field>

              <Field label="Phone" error={errors.phone?.message}>
                <Input type="tel" disabled={!canEdit} {...register('phone')} />
              </Field>
            </div>

            <Field
              label="Website"
              error={errors.website?.message}
              hint="For example, agency.com"
              className="sm:max-w-md"
            >
              <Input disabled={!canEdit} {...register('website')} />
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Business address" description="Appears on contracts and receipts." />
          <CardBody className="space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Address line 1" error={errors.addressLine1?.message}>
                <Input
                  disabled={!canEdit}
                  autoComplete="address-line1"
                  {...register('addressLine1')}
                />
              </Field>

              <Field label="Address line 2" error={errors.addressLine2?.message}>
                <Input
                  disabled={!canEdit}
                  autoComplete="address-line2"
                  {...register('addressLine2')}
                />
              </Field>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="City" error={errors.city?.message}>
                <Input disabled={!canEdit} autoComplete="address-level2" {...register('city')} />
              </Field>

              <Field label="Region" error={errors.region?.message}>
                <Input disabled={!canEdit} autoComplete="address-level1" {...register('region')} />
              </Field>

              <Field label="Postal code" error={errors.postalCode?.message}>
                <Input disabled={!canEdit} autoComplete="postal-code" {...register('postalCode')} />
              </Field>

              <Field label="Country" error={errors.countryCode?.message}>
                <Select
                  disabled={!canEdit}
                  options={countries}
                  placeholder="Choose a country"
                  {...register('countryCode')}
                />
              </Field>
            </div>
          </CardBody>
        </Card>

        {saveBar}
      </SettingsSection>

      <SettingsSection
        id="regional"
        isActive={activeSection === 'regional'}
        title="Regional"
        description="How money, dates and times are recorded and displayed."
      >
        <Card>
          <CardHeader
            title="Currency, time and language"
            description="These apply to this agency, not to your account."
          />
          <CardBody className="divide-line divide-y">
            <Field
              layout="row"
              label="Default currency"
              error={errors.defaultCurrency?.message}
              hint="Applies to new records. Existing ones keep the currency they were written in."
              required
              className="pb-5"
            >
              <Select disabled={!canEdit} options={currencies} {...register('defaultCurrency')} />
            </Field>

            <Field
              layout="row"
              label="Time zone"
              error={errors.timeZone?.message}
              hint="Pick-up and return times, and the agency's own idea of today, use this zone."
              required
              className="py-5"
            >
              <Select disabled={!canEdit} options={timeZones} {...register('timeZone')} />
            </Field>

            <Field
              layout="row"
              label="Language"
              error={errors.locale?.message}
              hint="Number, date and currency formatting follow it."
              required
              className="pt-5"
            >
              <Select
                disabled={!canEdit}
                options={SUPPORTED_LOCALES.map((locale) => ({ ...locale }))}
                {...register('locale')}
              />
            </Field>
          </CardBody>
        </Card>

        {currencyChanged ? (
          <Alert tone="caution" title="Existing records keep their currency">
            Contracts, payments and expenses already recorded in {organization.default_currency}{' '}
            stay in {organization.default_currency}. Only new records will default to the currency
            you choose here.
          </Alert>
        ) : null}

        {saveBar}

        {regionalExtra}
      </SettingsSection>
    </form>
  )
}
