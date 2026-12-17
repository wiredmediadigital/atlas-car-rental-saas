import { Alert, Button, Field, Input } from '@/components/ui'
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

function OptionalProductChoice({
  rentalId,
  product,
  onAdd,
  onRentalBlocked,
  rentalBlockedReason,
  pending,
}: {
  rentalId: string
  product: OptionalProductRow
  onAdd: (product: OptionalProductRow, quantity: number) => void
  onRentalBlocked: (message: string) => void
  rentalBlockedReason: string | null
  pending: boolean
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
    <div className="border-line flex flex-wrap items-center gap-3 rounded-md border p-3">
      <OptionalProductIcon
        kind={
          product.lifecycle_class === 'full_duration_protection' ? 'insurance' : product.charge_kind
        }
        className="text-brand-700 size-4 shrink-0"
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p className="text-ink text-sm font-medium">{product.name}</p>
        <p className="text-ink-subtle text-xs">
          {OPTIONAL_PRODUCT_BASIS_LABELS[product.pricing_basis]} ·{' '}
          {formatMoney(product.unit_price_minor, product.currency, { locale: organization.locale })}
          {product.lifecycle_class === 'full_duration_protection'
            ? ' · Full-duration protection'
            : ''}
        </p>
        {preview.data ? (
          <p className="text-ink-subtle mt-1 text-xs">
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
            {' · Total '}
            {formatMoney(preview.data.gross_minor, preview.data.currency, {
              locale: organization.locale,
            })}
          </p>
        ) : null}
        {preview.isError && !(invoiceAttributionBlocked || previewError === rentalBlockedReason) ? (
          <p className="text-critical-700 mt-1 text-xs">
            {preview.error instanceof Error
              ? preview.error.message
              : 'This product is not available for this rental.'}
          </p>
        ) : null}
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
        disabled={!preview.data || preview.isError}
        onClick={() => onAdd(product, quantity)}
      >
        Add product
      </Button>
    </div>
  )
}

export function OptionalProductPicker({ rentalId }: { rentalId: string }) {
  const organization = useOrganization()
  const [rentalBlockedReason, setRentalBlockedReason] = useState<string | null>(null)
  const products = useOptionalProducts()
  const timeline = useQuery({
    queryKey: ['organization', organization.id, 'rentals', rentalId, 'optional-product-timeline'],
    queryFn: () =>
      fetchOptionalProductTimeline(rentalId) as unknown as Promise<
        { product_id?: string; is_reversed?: boolean }[]
      >,
  })
  const client = useQueryClient()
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
  if (!products.data?.length) return null
  return (
    <section className="space-y-3" aria-labelledby="rental-products-title">
      <div>
        <h3 id="rental-products-title" className="text-ink text-sm font-semibold">
          Optional Products
        </h3>
        <p className="text-ink-subtle text-xs">
          Choose a configured product to add it with its saved price and taxes.
        </p>
      </div>
      {rentalBlockedReason ? <Alert tone="critical">{rentalBlockedReason}</Alert> : null}
      {add.isError ? (
        <Alert tone="critical">
          {add.error instanceof Error ? add.error.message : 'Could not add this product.'}
        </Alert>
      ) : null}
      {products.data
        .filter(
          (product) =>
            !(timeline.data ?? []).some(
              (row) => row.product_id === product.id && row.is_reversed !== true,
            ),
        )
        .map((product) => (
          <OptionalProductChoice
            key={product.id}
            rentalId={rentalId}
            product={product}
            onRentalBlocked={setRentalBlockedReason}
            rentalBlockedReason={rentalBlockedReason}
            pending={add.isPending}
            onAdd={(row, quantity) => add.mutate({ product: row, quantity })}
          />
        ))}
    </section>
  )
}
