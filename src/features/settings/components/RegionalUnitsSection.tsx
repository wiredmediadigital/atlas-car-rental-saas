import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import {
  Alert,
  Card,
  CardBody,
  CardHeader,
  Field,
  SaveBar,
  Select,
  useToast,
} from '@/components/ui'
import { updateOrganizationSettings } from '@/features/workspace/api'
import { useOrganizationSettings } from '@/features/workspace/useOrganizationSettings'
import { useOrganization } from '@/features/workspace/workspace-context'
import { queryKeys } from '@/lib/query/keys'
import { toErrorMessage } from '@/lib/supabase/errors'

/** The two values `organization_settings.distance_unit` is constrained to. */
export const DISTANCE_UNITS = [
  { value: 'km', label: 'Kilometres (km)' },
  { value: 'mi', label: 'Miles (mi)' },
] as const

/**
 * `first_day_of_week` is a smallint 0..6 with Sunday at 0, which is the
 * convention `Date.getDay()` and the calendar grid already use.
 */
export const WEEK_START_DAYS = [
  { value: '0', label: 'Sunday' },
  { value: '1', label: 'Monday' },
  { value: '2', label: 'Tuesday' },
  { value: '3', label: 'Wednesday' },
  { value: '4', label: 'Thursday' },
  { value: '5', label: 'Friday' },
  { value: '6', label: 'Saturday' },
] as const

export const UNIT_CHANGE_CAUTION =
  'Changing this relabels readings; it does not convert them. Pevvy stores odometer readings as plain numbers and never converts between kilometres and miles.'

export interface RegionalUnitsSectionProps {
  canEdit: boolean
  /** Lets Settings mark the Regional section as holding unsaved edits. */
  onDirtyChange?: (isDirty: boolean) => void
}

interface Draft {
  distanceUnit: string
  firstDayOfWeek: string
}

/**
 * The two regional preferences that live on `organization_settings` rather than
 * on the agency row.
 *
 * WHY THIS IS A SEPARATE CARD FROM CURRENCY, TIME ZONE AND LANGUAGE. Those three
 * are columns of `organizations` and save with the agency profile. These two are
 * `organization_settings`, a different table with a different write path. One
 * form spanning two tables would have to decide what a partial failure means;
 * two cards with two save bars does not.
 *
 * WHAT IS DELIBERATELY NOT HERE, and it is three of the seven fields E-5 names:
 *
 *   `date_format` and `time_format` are superseded by `organizations.locale`,
 *   which is already on this screen, already threaded through all 88 files that
 *   format a date, and already drives every date, time, number and currency in
 *   the product through `Intl`. Adding these two would be a second source of
 *   truth for the same question, and the one that lost would be the one that
 *   already works. The Language field's own hint says so: "Number, date and
 *   currency formatting follow it."
 *
 *   `volume_unit` has no surface to label. Fuel is recorded and displayed as a
 *   PERCENTAGE everywhere in the product -- `pickup_fuel_percent`,
 *   `return_fuel_percent` -- and no screen, document or report states a volume.
 *   A control for it would save and change nothing, which is the one thing this
 *   feature was told not to build.
 *
 * Both findings are recorded with their evidence rather than worked around.
 */
export function RegionalUnitsSection({ canEdit, onDirtyChange }: RegionalUnitsSectionProps) {
  const organization = useOrganization()
  const settingsQuery = useOrganizationSettings()
  const client = useQueryClient()
  const toast = useToast()

  const settings = settingsQuery.data
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)

  const stored: Draft = {
    distanceUnit: settings?.distance_unit === 'mi' ? 'mi' : 'km',
    firstDayOfWeek: String(settings?.first_day_of_week ?? 1),
  }
  const current = draft ?? stored

  const save = useMutation({
    mutationFn: (next: Draft) =>
      updateOrganizationSettings(organization.id, {
        distance_unit: next.distanceUnit,
        first_day_of_week: Number(next.firstDayOfWeek),
      }),
    onSuccess: async () => {
      setDraft(null)
      setError(null)
      await client.invalidateQueries({ queryKey: queryKeys.organizationSettings(organization.id) })
      toast.success('Regional units saved', 'Odometer readings and the calendar follow them.')
    },
    onError: (failure) => {
      const message = toErrorMessage(failure)
      setError(message)
      toast.error('Could not save the regional units', message)
    },
  })

  const isDirty =
    draft !== null &&
    (draft.distanceUnit !== stored.distanceUnit || draft.firstDayOfWeek !== stored.firstDayOfWeek)

  useEffect(() => {
    onDirtyChange?.(isDirty)
  }, [isDirty, onDirtyChange])

  const unitChanging = current.distanceUnit !== stored.distanceUnit

  const edit = (patch: Partial<Draft>) => setDraft({ ...current, ...patch })

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Units and the working week"
          description="How this agency measures distance, and which day its calendar starts on."
        />
        <CardBody className="divide-line divide-y">
          <Field
            layout="row"
            label="Distance unit"
            hint="Used for odometer readings, distance allowances and excess-distance charges. It can only be set before this agency records any distance: once a vehicle has an odometer reading, a service threshold or a cost recorded against one, the unit is fixed, because Pevvy stores those as plain numbers and converts between kilometres and miles nowhere. Rentals already agreed keep the unit they were agreed under either way."
            className="pb-5"
          >
            <Select
              disabled={!canEdit}
              value={current.distanceUnit}
              options={DISTANCE_UNITS.map((unit) => ({ ...unit }))}
              onChange={(event) => edit({ distanceUnit: event.target.value })}
            />
          </Field>

          <Field
            layout="row"
            label="Week starts on"
            hint="The first column of the calendar month view."
            className="pt-5"
          >
            <Select
              disabled={!canEdit}
              value={current.firstDayOfWeek}
              options={WEEK_START_DAYS.map((day) => ({ ...day }))}
              onChange={(event) => edit({ firstDayOfWeek: event.target.value })}
            />
          </Field>
        </CardBody>
      </Card>

      {unitChanging ? (
        <Alert tone="caution" title="This can only be set before any distance is recorded">
          {UNIT_CHANGE_CAUTION} So the save is refused once this agency has an odometer reading, a
          service threshold or a cost recorded against one — an odometer of 40,000 would otherwise
          become 40,000 {current.distanceUnit === 'mi' ? 'miles' : 'kilometres'}, the same number
          claiming a different distance. Rentals already agreed keep the unit they were agreed under
          and are unaffected.
        </Alert>
      ) : null}

      {error ? <Alert tone="critical">{error}</Alert> : null}

      {canEdit ? (
        <SaveBar
          isDirty={isDirty}
          isSaving={save.isPending}
          onDiscard={() => {
            setDraft(null)
            setError(null)
          }}
          onSave={() => save.mutate(current)}
          saveLabel="Save regional units"
          message="Unsaved changes to your regional units."
        />
      ) : null}
    </div>
  )
}
