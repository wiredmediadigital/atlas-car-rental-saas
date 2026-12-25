import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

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
  useToast,
} from '@/components/ui'
import { optionalProductKeys } from '@/features/rentals/optional-products'
import { useVehicleList } from '@/features/vehicles/queries'
import { useOrganization } from '@/features/workspace/workspace-context'
import { minorToDecimalString, parseMoneyToMinor } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'
import type { OptionalProductListRow, ProtectionClassification } from '@/types/database'

import {
  PROTECTION_CLASSIFICATIONS,
  setProductVehicles,
  setProtectionConfiguration,
} from '../protection-api'

/** How many of the fleet the picker can show before it has to say so. */
const VEHICLE_PAGE_SIZE = 100

export interface ProtectionPackageFormProps {
  product: OptionalProductListRow
  canEdit: boolean
  onClose: () => void
}

interface Draft {
  packageGroup: string
  classification: string
  customerExcess: string
  coverageConditions: string
  coverageExclusions: string
  displayOrder: string
  offeredAtCheckout: boolean
  appliesToWholeFleet: boolean
  vehicleIds: readonly string[]
}

function initialDraft(product: OptionalProductListRow, currency: string): Draft {
  return {
    packageGroup: product.package_group ?? '',
    classification: product.protection_classification ?? '',
    customerExcess:
      product.customer_excess_minor === null
        ? ''
        : minorToDecimalString(product.customer_excess_minor, currency),
    coverageConditions: product.coverage_conditions ?? '',
    coverageExclusions: product.coverage_exclusions ?? '',
    displayOrder: product.display_order === null ? '' : String(product.display_order),
    offeredAtCheckout: product.offered_at_checkout === true,
    appliesToWholeFleet: product.vehicle_ids.length === 0,
    vehicleIds: product.vehicle_ids,
  }
}

/**
 * The protection attributes of one package.
 *
 * Everything the catalogue already owns — the name, the description, the price,
 * the currency, the taxes, archiving — belongs to Optional products and is not
 * repeated here. This form configures what makes a product a protection
 * package, and nothing else, so the two screens cannot disagree about what a
 * product is.
 *
 * Nothing is defaulted. Every field arrives empty for the agency to author,
 * because an excess figure or a sentence about cover that Pevvy invented would
 * read to a renter as a term the agency had agreed to.
 */
export function ProtectionPackageForm({ product, canEdit, onClose }: ProtectionPackageFormProps) {
  const organization = useOrganization()
  const client = useQueryClient()
  const toast = useToast()

  const [draft, setDraft] = useState<Draft>(() =>
    initialDraft(product, organization.default_currency),
  )
  const [error, setError] = useState<string | null>(null)
  const [vehicleSearch, setVehicleSearch] = useState('')

  const vehicles = useVehicleList({
    page: 1,
    pageSize: VEHICLE_PAGE_SIZE,
    search: vehicleSearch.trim() || undefined,
  })

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }))

  const toggleVehicle = (vehicleId: string) =>
    setDraft((current) => ({
      ...current,
      vehicleIds: current.vehicleIds.includes(vehicleId)
        ? current.vehicleIds.filter((id) => id !== vehicleId)
        : [...current.vehicleIds, vehicleId],
    }))

  const save = useMutation({
    mutationFn: async (input: {
      customerExcessMinor: number | null
      displayOrder: number | null
      vehicleIds: readonly string[]
    }) => {
      await setProtectionConfiguration({
        productId: product.id,
        packageGroup: draft.packageGroup.trim() || null,
        classification: (draft.classification || null) as ProtectionClassification | null,
        customerExcessMinor: input.customerExcessMinor,
        coverageConditions: draft.coverageConditions.trim() || null,
        coverageExclusions: draft.coverageExclusions.trim() || null,
        displayOrder: input.displayOrder,
        offeredAtCheckout: draft.offeredAtCheckout,
      })
      await setProductVehicles(product.id, input.vehicleIds)
    },
    onSuccess: async () => {
      setError(null)
      await client.invalidateQueries({ queryKey: optionalProductKeys.all(organization.id) })
      toast.success('Protection package saved')
      onClose()
    },
    onError: (failure) => {
      const message = toErrorMessage(failure)
      setError(message)
      toast.error('Could not save the protection package', message)
    },
  })

  const refuse = (message: string) => {
    setError(message)
    toast.error('Could not save the protection package', message)
  }

  /*
   * Checked here rather than inside the mutation. A refusal thrown from the
   * mutation passes through `toErrorMessage`, which flattens it to "Something
   * went wrong" — and a message about one box has to name that box.
   */
  const submit = () => {
    const excess = draft.customerExcess.trim()
    let customerExcessMinor: number | null = null
    if (excess !== '') {
      const parsed = parseMoneyToMinor(excess, organization.default_currency)
      if (parsed === null || parsed < 0 || parsed > Number.MAX_SAFE_INTEGER) {
        return refuse(
          'Enter a customer excess of zero or more in the agency currency, or leave it empty.',
        )
      }
      customerExcessMinor = parsed
    }

    const order = draft.displayOrder.trim()
    let displayOrder: number | null = null
    if (order !== '') {
      const parsed = Number(order)
      if (!Number.isInteger(parsed) || parsed < 0) {
        return refuse('Enter a display position of zero or more, or leave it empty.')
      }
      displayOrder = parsed
    }

    if (draft.classification !== '' && product.lifecycle_class !== 'full_duration_protection') {
      return refuse(
        'A protection classification belongs on a full-duration protection product. Change the product lifecycle under Optional products first.',
      )
    }

    const vehicleIds = draft.appliesToWholeFleet ? [] : draft.vehicleIds
    if (!draft.appliesToWholeFleet && vehicleIds.length === 0) {
      return refuse('Choose at least one vehicle, or set the package to apply to the whole fleet.')
    }

    setError(null)
    save.mutate({ customerExcessMinor, displayOrder, vehicleIds })
  }

  const selectedClassification = PROTECTION_CLASSIFICATIONS.find(
    (entry) => entry.value === draft.classification,
  )

  return (
    <Card>
      <CardHeader
        title={`Configure ${product.name}`}
        description="Protection attributes only. The name, price and taxes are set under Optional products."
      />
      <CardBody className="space-y-5">
        {error ? <Alert tone="critical">{error}</Alert> : null}

        <Field
          label="Offer this package at checkout"
          hint="Until this is on, the package is configured but never offered, and the database will refuse a rental that claims it was."
        >
          <Switch
            checked={draft.offeredAtCheckout}
            disabled={!canEdit}
            onChange={(event) => set('offeredAtCheckout', event.target.checked)}
          />
        </Field>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Package name for grouping"
            hint="Groups several packages under one name on screen. It enforces nothing."
          >
            <Input
              value={draft.packageGroup}
              maxLength={100}
              disabled={!canEdit}
              onChange={(event) => set('packageGroup', event.target.value)}
            />
          </Field>

          <Field
            label="Classification"
            hint={selectedClassification?.hint ?? 'What kind of arrangement this package is.'}
          >
            <Select
              value={draft.classification}
              disabled={!canEdit}
              placeholder="Not classified"
              options={PROTECTION_CLASSIFICATIONS.map((entry) => ({
                value: entry.value,
                label: entry.label,
              }))}
              onChange={(event) => set('classification', event.target.value)}
            />
          </Field>

          <Field
            label={`Customer excess (${organization.default_currency})`}
            hint="What the renter remains liable for. Leave empty if you have not set one — nothing is assumed."
          >
            <Input
              value={draft.customerExcess}
              inputMode="decimal"
              disabled={!canEdit}
              onChange={(event) => set('customerExcess', event.target.value)}
            />
          </Field>

          <Field
            label="Display position"
            hint="Lower numbers come first. Packages without one are listed after those with one."
          >
            <Input
              value={draft.displayOrder}
              inputMode="numeric"
              disabled={!canEdit}
              onChange={(event) => set('displayOrder', event.target.value)}
            />
          </Field>
        </div>

        <Field
          label="Coverage conditions"
          hint="Your own wording, for this package. Pevvy supplies no text here."
        >
          <Textarea
            value={draft.coverageConditions}
            rows={4}
            maxLength={2000}
            disabled={!canEdit}
            onChange={(event) => set('coverageConditions', event.target.value)}
          />
        </Field>

        <Field
          label="Coverage exclusions"
          hint="What this package does not cover, in your own words."
        >
          <Textarea
            value={draft.coverageExclusions}
            rows={4}
            maxLength={2000}
            disabled={!canEdit}
            onChange={(event) => set('coverageExclusions', event.target.value)}
          />
        </Field>

        <fieldset className="space-y-3">
          <legend className="text-[0.8125rem] font-medium">Vehicles this package applies to</legend>

          <Field label="Applies to" hideLabel>
            <Select
              value={draft.appliesToWholeFleet ? 'all' : 'selected'}
              disabled={!canEdit}
              aria-label="Vehicles this package applies to"
              options={[
                { value: 'all', label: 'Every vehicle in the fleet' },
                { value: 'selected', label: 'Only the vehicles I choose' },
              ]}
              onChange={(event) => set('appliesToWholeFleet', event.target.value === 'all')}
            />
          </Field>

          {draft.appliesToWholeFleet ? (
            <p className="text-ink-subtle text-[0.75rem]">
              Including vehicles added later. Nothing is written out per vehicle, so the package
              does not quietly stop applying to the next car you buy.
            </p>
          ) : (
            <div className="space-y-3">
              <Field label="Search the fleet" hideLabel>
                <Input
                  value={vehicleSearch}
                  placeholder="Search by make, model or plate"
                  disabled={!canEdit}
                  onChange={(event) => setVehicleSearch(event.target.value)}
                />
              </Field>

              <div className="border-line max-h-64 space-y-1 overflow-y-auto rounded-lg border p-3">
                {(vehicles.data?.rows ?? []).map((vehicle) => (
                  <label
                    key={vehicle.vehicle_id}
                    className="flex items-center gap-2 text-[0.8125rem]"
                    htmlFor={`protection-vehicle-${vehicle.vehicle_id}`}
                  >
                    <input
                      id={`protection-vehicle-${vehicle.vehicle_id}`}
                      type="checkbox"
                      disabled={!canEdit}
                      checked={draft.vehicleIds.includes(vehicle.vehicle_id)}
                      onChange={() => toggleVehicle(vehicle.vehicle_id)}
                    />
                    <span>
                      {vehicle.make} {vehicle.model}
                      {vehicle.registration_plate ? ` · ${vehicle.registration_plate}` : ''}
                    </span>
                  </label>
                ))}

                {vehicles.data !== undefined && vehicles.data.rows.length === 0 ? (
                  <p className="text-ink-subtle text-[0.75rem]">No vehicle matches that search.</p>
                ) : null}
              </div>

              {vehicles.data !== undefined && vehicles.data.total > vehicles.data.rows.length ? (
                <p className="text-ink-subtle text-[0.75rem]">
                  Showing {vehicles.data.rows.length} of {vehicles.data.total} vehicles. Search to
                  reach the rest; the ones you have already chosen stay chosen.
                </p>
              ) : null}

              <p className="text-ink-subtle text-[0.75rem]">
                {draft.vehicleIds.length} vehicle{draft.vehicleIds.length === 1 ? '' : 's'} chosen.
              </p>
            </div>
          )}
        </fieldset>

        {canEdit ? (
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
              Cancel
            </Button>
            <Button onClick={submit} isLoading={save.isPending}>
              Save protection package
            </Button>
          </div>
        ) : null}
      </CardBody>
    </Card>
  )
}
