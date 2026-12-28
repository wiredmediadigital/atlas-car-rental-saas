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
import { TaxSelectionControl } from '@/features/taxes/components/TaxSelectionControl'
import { useVehicleList } from '@/features/vehicles/queries'
import { useOrganization } from '@/features/workspace/workspace-context'
import { minorToDecimalString, parseMoneyToMinor } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'
import type { OptionalProductListRow, ProtectionClassification } from '@/types/database'

import { PROTECTION_CLASSIFICATIONS, saveProtectionPackage } from '../protection-api'

/** How many of the fleet the picker can show before it has to say so. */
const VEHICLE_PAGE_SIZE = 100

export interface ProtectionPackageFormProps {
  /** Null creates a package. A row edits that one. */
  product: OptionalProductListRow | null
  canEdit: boolean
  onClose: () => void
}

interface Draft {
  name: string
  description: string
  price: string
  taxIds: readonly string[] | null
  packageGroup: string
  classification: string
  customerExcess: string
  coverageConditions: string
  coverageExclusions: string
  displayOrder: string
  availableForSelection: boolean
  appliesToWholeFleet: boolean
  vehicleIds: readonly string[]
}

const BLANK: Draft = {
  name: '',
  description: '',
  price: '',
  taxIds: null,
  packageGroup: '',
  classification: '',
  customerExcess: '',
  coverageConditions: '',
  coverageExclusions: '',
  displayOrder: '',
  availableForSelection: false,
  appliesToWholeFleet: true,
  vehicleIds: [],
}

function initialDraft(product: OptionalProductListRow | null, currency: string): Draft {
  if (!product) return BLANK
  return {
    name: product.name,
    description: product.description ?? '',
    price: minorToDecimalString(product.unit_price_minor, currency),
    taxIds: product.tax_ids,
    packageGroup: product.package_group ?? '',
    classification: product.protection_classification ?? '',
    customerExcess:
      product.customer_excess_minor === null
        ? ''
        : minorToDecimalString(product.customer_excess_minor, currency),
    coverageConditions: product.coverage_conditions ?? '',
    coverageExclusions: product.coverage_exclusions ?? '',
    displayOrder: product.display_order === null ? '' : String(product.display_order),
    availableForSelection: product.offered_at_checkout === true,
    appliesToWholeFleet: product.vehicle_ids.length === 0,
    vehicleIds: product.vehicle_ids,
  }
}

/**
 * One protection package, whole.
 *
 * WHAT CHANGED, AND WHY. This form used to configure only the protection
 * attributes of a product somebody had already created under Optional
 * products: the name, the price and the taxes were on another screen, and an
 * agency setting protection up for the first time had to visit two screens in
 * the right order and know the second one existed. That split is what the
 * owner's amendment closes. Protection packages have one authoritative
 * workspace now, and this is it.
 *
 * It saves through `protection_package_upsert`, which writes the product, its
 * taxes, its protection configuration and its vehicle applicability in ONE
 * transaction. That matters: four separate requests give three chances to stop
 * halfway and leave a package priced but covering nothing, or classified but
 * applying to no vehicle.
 *
 * WHAT IS NOT OFFERED HERE, deliberately:
 *
 * - **A pricing frequency.** Protection is priced per day of the hire and the
 *   database refuses anything else for a full-duration package, because the
 *   cover runs for the whole hire and any authorized extension. A dropdown
 *   whose other option is always refused would be a lie about the choice.
 * - **A charge kind.** `insurance` is the FINANCIAL classification the ledger,
 *   the tax engine and every existing protection line already use. What the
 *   customer is told this package is comes from the classification below, and
 *   a damage waiver is never called insurance anywhere a person reads it.
 * - **Any default.** No excess, no sample conditions, no suggested exclusions.
 *   A figure or a sentence Pevvy wrote would be read by a renter as a term the
 *   agency had agreed to.
 *
 * Editing preserves the package's identity: the same product id, the same
 * rentals attached to it, and the terms every existing rental agreed to, which
 * were snapshotted onto the rental when it was sold and are never read back
 * from here.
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
    mutationFn: (input: {
      unitPriceMinor: number
      customerExcessMinor: number | null
      displayOrder: number | null
      vehicleIds: readonly string[]
      taxIds: readonly string[]
    }) =>
      saveProtectionPackage({
        organizationId: organization.id,
        productId: product?.id ?? null,
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        unitPriceMinor: input.unitPriceMinor,
        currency: organization.default_currency,
        taxIds: input.taxIds,
        classification: (draft.classification || null) as ProtectionClassification | null,
        customerExcessMinor: input.customerExcessMinor,
        coverageConditions: draft.coverageConditions.trim() || null,
        coverageExclusions: draft.coverageExclusions.trim() || null,
        packageGroup: draft.packageGroup.trim() || null,
        displayOrder: input.displayOrder,
        availableForSelection: draft.availableForSelection,
        vehicleIds: input.vehicleIds,
      }),
    onSuccess: async () => {
      setError(null)
      await client.invalidateQueries({ queryKey: optionalProductKeys.all(organization.id) })
      toast.success(product ? 'Protection package saved' : 'Protection package created')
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
    if (draft.name.trim() === '') {
      return refuse('Give the package a name. It is what staff and the renter both see.')
    }

    const unitPriceMinor = parseMoneyToMinor(draft.price, organization.default_currency)
    if (unitPriceMinor === null || unitPriceMinor <= 0) {
      return refuse(`Enter a daily price above zero in ${organization.default_currency}.`)
    }

    if (draft.taxIds === null) {
      return refuse('Choose the taxes that apply to this package, or choose no taxes.')
    }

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

    const vehicleIds = draft.appliesToWholeFleet ? [] : draft.vehicleIds
    if (!draft.appliesToWholeFleet && vehicleIds.length === 0) {
      return refuse('Choose at least one vehicle, or set the package to apply to the whole fleet.')
    }

    setError(null)
    save.mutate({
      unitPriceMinor,
      customerExcessMinor,
      displayOrder,
      vehicleIds,
      taxIds: draft.taxIds,
    })
  }

  const selectedClassification = PROTECTION_CLASSIFICATIONS.find(
    (entry) => entry.value === draft.classification,
  )

  return (
    <Card>
      <CardHeader
        title={product ? `Configure ${product.name}` : 'Create a protection package'}
        description="Everything a package is, in one place: what it costs, what it covers, the excess the renter keeps and the vehicles it applies to."
      />
      <CardBody className="space-y-5">
        {error ? <Alert tone="critical">{error}</Alert> : null}

        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Package name"
            required
            hint="What staff choose and what the renter is shown."
          >
            <Input
              value={draft.name}
              maxLength={120}
              disabled={!canEdit}
              onChange={(event) => set('name', event.target.value)}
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
            label={`Price per day (${organization.default_currency})`}
            required
            hint="Tax-exclusive. Protection is priced per day of the hire, including any authorized extension — a full-duration package cannot be priced any other way."
          >
            <Input
              value={draft.price}
              inputMode="decimal"
              disabled={!canEdit}
              onChange={(event) => set('price', event.target.value)}
            />
          </Field>

          <Field
            label={`Customer excess (${organization.default_currency})`}
            hint="What the renter remains liable for. Leave it empty if you have not set one — nothing is assumed, and an excess is a ceiling on a damage charge rather than an amount owed."
          >
            <Input
              value={draft.customerExcess}
              inputMode="decimal"
              disabled={!canEdit}
              onChange={(event) => set('customerExcess', event.target.value)}
            />
          </Field>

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

        <Field label="Description" hint="A line of your own, shown beside the package.">
          <Textarea
            value={draft.description}
            rows={2}
            maxLength={500}
            disabled={!canEdit}
            onChange={(event) => set('description', event.target.value)}
          />
        </Field>

        <TaxSelectionControl
          selectedTaxIds={draft.taxIds}
          onChange={(taxIds) => set('taxIds', taxIds)}
          disabled={!canEdit}
          label="Taxes on this package"
          hint="Applied whenever the package is sold, at the rate in force on the day it is sold."
        />

        <Field
          label="Available for selection on a rental"
          hint="Until this is on, the package is configured but can never be sold, and the database will refuse a rental that claims it was."
        >
          <Switch
            checked={draft.availableForSelection}
            disabled={!canEdit}
            onChange={(event) => set('availableForSelection', event.target.checked)}
          />
        </Field>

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
              {product ? 'Save protection package' : 'Create protection package'}
            </Button>
          </div>
        ) : null}
      </CardBody>
    </Card>
  )
}
