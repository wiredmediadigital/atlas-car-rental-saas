import { Alert, Button, Field, Input, Select } from '@/components/ui'
import { formatDateTime } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { addOptionalProduct, fetchOptionalProductTimeline, previewOptionalProduct } from '../api'
import { useOptionalProducts } from '../queries'
import {
  OPTIONAL_PRODUCT_BASIS_LABELS,
  optionalProductKeys,
  type OptionalProductRow,
} from '../optional-products'
import { formatTaxRatePpm } from '@/features/taxes/precision'
import { useOrganization } from '@/features/workspace/workspace-context'
import { OptionalProductIcon } from './OptionalProductIcon'
import { CHARGE_KIND_LABELS } from '../pricing'
import { describeProtectionClassification } from '../protection-decision'

/**
 * Whether a package covers this vehicle.
 *
 * No rows at all means the whole fleet, which is how `optional_product_vehicles`
 * stores it and how `app.optional_product_applies_to_vehicle` reads it. The
 * server refuses an ineligible sale outright since `20270129100000`; filtering
 * here is so the desk is never offered a card that previews, fails, and prints
 * whatever sentence the refusal happened to map to.
 */
const appliesToVehicle = (product: OptionalProductRow, vehicleId: string | null) => {
  // `?? []` because an absent list and an empty one mean the same thing --
  // every vehicle -- and a picker that threw here would take the whole
  // catalogue down rather than offer one package too many.
  const ids = product.vehicle_ids ?? []
  return ids.length === 0 || (vehicleId !== null && ids.includes(vehicleId))
}

const isProtection = (product: OptionalProductRow) =>
  product.lifecycle_class === 'full_duration_protection'

function OptionalProductChoice({
  rentalId,
  product,
  onAdd,
  onRentalBlocked,
  rentalBlockedReason,
  pending,
  alreadyAdded,
}: {
  rentalId: string
  product: OptionalProductRow
  onAdd: (product: OptionalProductRow, quantity: number) => void
  onRentalBlocked: (message: string) => void
  rentalBlockedReason: string | null
  pending: boolean
  alreadyAdded: boolean
}) {
  const organization = useOrganization()
  const [quantity, setQuantity] = useState(1)
  const preview = useQuery({
    queryKey: [
      'organization',
      organization.id,
      'rentals',
      rentalId,
      'optional-preview',
      product.id,
      quantity,
    ],
    queryFn: () => previewOptionalProduct(rentalId, product.id, quantity),
    retry: false,
  })
  const previewError = preview.error instanceof Error ? preview.error.message : ''
  const invoiceAttributionBlocked = previewError.includes(
    'issued invoice without line-level tax attribution',
  )
  useEffect(() => {
    if (invoiceAttributionBlocked) onRentalBlocked(previewError)
  }, [invoiceAttributionBlocked, onRentalBlocked, previewError])
  return (
    <article className="border-line flex min-w-0 flex-col gap-3 rounded-lg border bg-surface p-3">
      <div className="flex min-w-0 items-start gap-2">
        <OptionalProductIcon
          kind={
            product.lifecycle_class === 'full_duration_protection'
              ? 'insurance'
              : product.charge_kind
          }
          className="text-brand-700 size-4 shrink-0"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p className="text-ink text-sm font-medium">{product.name}</p>
          {/*
            WHAT THIS PACKAGE IS, in the agency's own classification.

            `charge_kind` is `insurance` for every protection package, because
            that is the financial classification the ledger, the tax engine and
            every existing protection line use. It is not what the thing IS. A
            damage waiver is a contractual promise by the agency, not a policy
            underwritten by anybody, and calling it insurance in front of a
            customer is a claim Pevvy must never make on an agency's behalf.
          */}
          <p className="text-ink-subtle text-xs">
            {isProtection(product)
              ? describeProtectionClassification(product.protection_classification)
              : CHARGE_KIND_LABELS[product.charge_kind]}{' '}
            · {OPTIONAL_PRODUCT_BASIS_LABELS[product.pricing_basis]} ·{' '}
            {formatMoney(product.unit_price_minor, product.currency, {
              locale: organization.locale,
            })}
          </p>
          {isProtection(product) ? (
            <p className="text-ink-subtle mt-1 text-xs">
              {product.customer_excess_minor === null
                ? 'No excess recorded for this package'
                : `Customer excess ${formatMoney(product.customer_excess_minor, product.currency, {
                    locale: organization.locale,
                  })}`}
              {' · '}
              {product.vehicle_ids.length === 0
                ? 'Applies to the whole fleet'
                : `Applies to ${product.vehicle_ids.length} vehicle${
                    product.vehicle_ids.length === 1 ? '' : 's'
                  }, this one among them`}
            </p>
          ) : null}
          {preview.data ? (
            <p className="text-ink mt-2 text-sm font-semibold tabular-nums" data-numeric>
              Total{' '}
              {formatMoney(preview.data.gross_minor, preview.data.currency, {
                locale: organization.locale,
              })}
            </p>
          ) : null}
          {preview.data ? (
            <details className="text-ink-subtle mt-2 text-xs">
              <summary className="cursor-pointer font-medium text-ink">
                Price and tax details
              </summary>
              <div className="mt-2 space-y-1">
                <p>
                  {product.pricing_basis === 'per_day'
                    ? `${preview.data.billable_days} applicable day${preview.data.billable_days === 1 ? '' : 's'}`
                    : product.pricing_basis === 'per_unit'
                      ? `Quantity ${preview.data.quantity}`
                      : 'Once for the rental'}
                  {' · '}
                  {formatDateTime(new Date(preview.data.service_starts_at), {
                    locale: organization.locale,
                    timeZone: organization.time_zone,
                  })}
                  {' – '}
                  {formatDateTime(new Date(preview.data.service_ends_at), {
                    locale: organization.locale,
                    timeZone: organization.time_zone,
                  })}
                  {' · Net '}
                  {formatMoney(preview.data.net_minor, preview.data.currency, {
                    locale: organization.locale,
                  })}
                  {preview.data.tax_components.map(
                    (tax) =>
                      ` · ${tax.display_name} (${formatTaxRatePpm(tax.rate_ppm)}): ${formatMoney(tax.tax_minor, preview.data.currency, { locale: organization.locale })}`,
                  )}
                </p>
              </div>
            </details>
          ) : null}
          {isProtection(product) &&
          (product.coverage_conditions !== null || product.coverage_exclusions !== null) ? (
            <details className="text-ink-subtle mt-2 text-xs">
              <summary className="text-ink cursor-pointer font-medium">
                What this package covers
              </summary>
              <div className="mt-2 space-y-2">
                {product.coverage_conditions ? (
                  <div>
                    <p className="text-ink font-medium">Conditions</p>
                    <p className="whitespace-pre-wrap">{product.coverage_conditions}</p>
                  </div>
                ) : null}
                {product.coverage_exclusions ? (
                  <div>
                    <p className="text-ink font-medium">Not covered</p>
                    <p className="whitespace-pre-wrap">{product.coverage_exclusions}</p>
                  </div>
                ) : null}
              </div>
            </details>
          ) : null}
          {preview.isError &&
          !(invoiceAttributionBlocked || previewError === rentalBlockedReason) ? (
            <p className="text-critical-700 mt-1 text-xs">
              {preview.error instanceof Error
                ? preview.error.message
                : 'This product is not available for this rental.'}
            </p>
          ) : null}
        </div>
      </div>
      {product.pricing_basis === 'per_unit' ? (
        <Field label={`${product.name} quantity`}>
          <Input
            type="number"
            min={1}
            max={1000}
            step={1}
            value={quantity}
            onChange={(event) =>
              setQuantity(Math.max(1, Math.min(1000, Number(event.target.value) || 1)))
            }
            className="w-20"
          />
        </Field>
      ) : null}
      <Button
        size="sm"
        variant="secondary"
        isLoading={pending}
        disabled={!preview.data || preview.isError || alreadyAdded}
        onClick={() => onAdd(product, quantity)}
      >
        {alreadyAdded ? 'Already added' : 'Add product'}
      </Button>
    </article>
  )
}

/**
 * The catalogue, offered against one rental.
 *
 * `rentalCommenced` is the same fact ChargesPanel reads: the vehicle has
 * actually gone out. Once it has, full-duration protection is no longer on
 * offer -- the server refuses it outright -- so it is taken out of the
 * catalogue rather than shown as a card that previews, fails, and prints
 * whatever sentence the refusal happened to map to. A product nobody can add
 * is not a choice, and the desk should be told where the decision now lives.
 */
export function OptionalProductPicker({
  rentalId,
  vehicleId = null,
  rentalCommenced = false,
}: {
  rentalId: string
  /** The vehicle on this rental, which decides what may be sold against it. */
  vehicleId?: string | null
  rentalCommenced?: boolean
}) {
  const organization = useOrganization()
  const [rentalBlockedReason, setRentalBlockedReason] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [expanded, setExpanded] = useState(true)
  const products = useOptionalProducts()
  const timeline = useQuery({
    queryKey: ['organization', organization.id, 'rentals', rentalId, 'optional-product-timeline'],
    queryFn: () =>
      fetchOptionalProductTimeline(rentalId) as unknown as Promise<
        { product_id?: string; is_reversed?: boolean }[]
      >,
  })
  const client = useQueryClient()
  /*
   * Everything this rental can still be offered. Protection leaves the list the
   * moment the vehicle goes out; the decision is recorded at hand-over, and
   * after that it is locked by `app.guard_optional_product_reversal`.
   */
  const offerable = (products.data ?? []).filter(
    (product) => !(rentalCommenced && isProtection(product)),
  )
  const protectionWithheld = (products.data ?? []).length !== offerable.length
  /*
   * And a package restricted to some vehicles is not offered on one it does
   * not cover. The server refuses such a sale anyway; this is so the desk is
   * never shown a price it cannot sell at.
   */
  const eligibleProducts = offerable.filter((product) => appliesToVehicle(product, vehicleId))
  const ineligibleForVehicle = offerable.length - eligibleProducts.length
  /*
   * The rental period banner is read off a real preview, so it has to be read
   * off a product this rental can actually be offered. Taking products.data[0]
   * blindly asked the server about protection on a rental that has gone out,
   * which fails, and the banner then vanished for a reason nothing explained.
   */
  const firstProduct = eligibleProducts[0]
  const schedulePreview = useQuery({
    queryKey: [
      'organization',
      organization.id,
      'rentals',
      rentalId,
      'optional-preview',
      firstProduct?.id,
      1,
    ],
    queryFn: () => previewOptionalProduct(rentalId, firstProduct!.id, 1),
    enabled: Boolean(firstProduct),
    retry: false,
  })
  const categories = [...new Set(eligibleProducts.map((product) => product.charge_kind))].sort()
  const visibleProducts = eligibleProducts.filter(
    (product) =>
      (product.name + ' ' + (product.description ?? ''))
        .toLocaleLowerCase()
        .includes(search.trim().toLocaleLowerCase()) &&
      (category === 'all' || product.charge_kind === category),
  )
  const add = useMutation({
    mutationFn: (selection: { product: OptionalProductRow; quantity: number }) =>
      addOptionalProduct({ rentalId, ...selection, requestId: crypto.randomUUID() }),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['organization', organization.id, 'rentals'] }),
        client.invalidateQueries({ queryKey: optionalProductKeys.all(organization.id) }),
      ])
    },
  })
  if (products.isLoading || timeline.isLoading)
    return <p className="text-ink-subtle text-sm">Loading configured products…</p>
  if (products.isError || timeline.isError)
    return <Alert tone="critical">Could not load Optional Products.</Alert>
  /*
   * Nothing configured means nothing to say. Something configured but all of
   * it withheld -- because the vehicle has gone out, or because none of it
   * applies to this vehicle -- is a different thing, and the notes below are
   * the only place the desk would learn where the catalogue went.
   */
  if (!eligibleProducts.length && !protectionWithheld && ineligibleForVehicle === 0) return null
  return (
    <section className="space-y-3" aria-labelledby="rental-products-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="rental-products-title" className="text-ink text-sm font-semibold">
            Optional Products
          </h3>
          <p className="text-ink-subtle text-xs">
            Choose a configured product to add it with its saved price and taxes.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Collapse catalogue' : 'Browse products'}
        </Button>
      </div>
      {ineligibleForVehicle > 0 ? (
        <p className="text-ink-subtle text-xs" data-testid="vehicle-ineligible">
          {ineligibleForVehicle} configured product
          {ineligibleForVehicle === 1 ? ' does' : 's do'} not apply to this vehicle, so
          {ineligibleForVehicle === 1 ? ' it is' : ' they are'} not offered here.
        </p>
      ) : null}
      {protectionWithheld ? (
        <p className="text-ink-subtle text-xs" data-testid="protection-withheld">
          Vehicle protection is not listed here. It is agreed with the customer at hand-over and is
          locked once the vehicle has gone out.
        </p>
      ) : null}
      {expanded ? (
        <>
          {schedulePreview.data ? (
            <p className="border-line rounded-md border bg-surface-muted px-3 py-2 text-xs text-ink-subtle">
              Rental period:{' '}
              {formatDateTime(new Date(schedulePreview.data.service_starts_at), {
                locale: organization.locale,
                timeZone: organization.time_zone,
              })}{' '}
              –{' '}
              {formatDateTime(new Date(schedulePreview.data.service_ends_at), {
                locale: organization.locale,
                timeZone: organization.time_zone,
              })}{' '}
              · {schedulePreview.data.billable_days} billable days
            </p>
          ) : null}
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Search products">
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search products"
              />
            </Field>
            <Field label="Category">
              <Select
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                options={[
                  { value: 'all', label: 'All categories' },
                  ...categories.map((value) => ({
                    value,
                    label: CHARGE_KIND_LABELS[value],
                  })),
                ]}
              />
            </Field>
          </div>
          {rentalBlockedReason ? <Alert tone="critical">{rentalBlockedReason}</Alert> : null}
          {add.isError ? (
            <Alert tone="critical">
              {add.error instanceof Error ? add.error.message : 'Could not add this product.'}
            </Alert>
          ) : null}
          {visibleProducts.length ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visibleProducts.map((product) => {
                const alreadyAdded = (timeline.data ?? []).some(
                  (row) => row.product_id === product.id && row.is_reversed !== true,
                )
                return (
                  <OptionalProductChoice
                    key={product.id}
                    rentalId={rentalId}
                    product={product}
                    onRentalBlocked={setRentalBlockedReason}
                    rentalBlockedReason={rentalBlockedReason}
                    pending={add.isPending}
                    alreadyAdded={alreadyAdded}
                    onAdd={(row, quantity) => add.mutate({ product: row, quantity })}
                  />
                )
              })}
            </div>
          ) : (
            <p className="text-ink-subtle text-sm">No products match this search.</p>
          )}
        </>
      ) : null}
    </section>
  )
}
