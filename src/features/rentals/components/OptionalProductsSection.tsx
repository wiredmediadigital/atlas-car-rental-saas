import { Archive, PackagePlus, Pencil, RotateCcw, ShieldCheck } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { Alert, Button, Card, CardBody, CardHeader, Field, Input, Select } from '@/components/ui'
import { TaxSelectionControl } from '@/features/taxes/components/TaxSelectionControl'
import { useOrganizationTaxes } from '@/features/taxes/queries'
import { useOrganization } from '@/features/workspace/workspace-context'
import { formatMoney, parseMoneyToMinor } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'
import type { RentalChargeKind } from '@/types/database'

import { CHARGE_KIND_LABELS } from '../pricing'
import { OptionalProductIcon } from './OptionalProductIcon'
import {
  OPTIONAL_PRODUCT_BASIS_LABELS,
  OPTIONAL_PRODUCT_CHARGE_KINDS,
  optionalProductKeys,
  type OptionalProductBasis,
  type OptionalProductLifecycle,
  type OptionalProductRow,
} from '../optional-products'
import { listOptionalProducts, saveOptionalProduct, setOptionalProductArchived } from '../api'

const productsKey = (organizationId: string) => optionalProductKeys.list(organizationId, true)

/**
 * The categories an ordinary extra can carry.
 *
 * `insurance` is left out on purpose. It is the financial classification of a
 * protection charge, and a product carrying it must also be a full-duration
 * protection package — the database refuses any other combination. Offering it
 * beside a lifecycle dropdown that no longer has the matching option would be
 * a choice that is always refused.
 */
const CATALOGUE_CHARGE_KINDS = OPTIONAL_PRODUCT_CHARGE_KINDS.filter((kind) => kind !== 'insurance')

const isProtection = (product: { lifecycle_class: OptionalProductLifecycle }) =>
  product.lifecycle_class === 'full_duration_protection'

/**
 * The catalogue of extras staff can add to a hire.
 *
 * PROTECTION PACKAGES APPEAR HERE AND ARE NOT CONFIGURED HERE. A package is an
 * optional product — that is what it is, and this is the catalogue it is sold
 * from, so hiding it would be a lie about the product list. But its price, its
 * taxes, its classification, its excess, what it covers and the vehicles it
 * applies to are written together, in one transaction, under Protection and
 * waivers. Two screens able to change a package's price is exactly how the two
 * end up disagreeing about what the customer agreed to, which is the problem
 * the owner's amendment exists to close.
 *
 * So a protection row here shows what it is and offers no Edit. Archiving
 * stays, because that is a catalogue decision about whether a product is still
 * sold at all, and it is the same decision for every product in the list.
 */
export function OptionalProductsSection({
  canEdit,
  onManageProtection,
}: {
  canEdit: boolean
  /** Takes the administrator to the one place a package is configured. */
  onManageProtection?: (() => void) | undefined
}) {
  const organization = useOrganization()
  const taxes = useOrganizationTaxes()
  const client = useQueryClient()
  const query = useQuery({
    queryKey: productsKey(organization.id),
    queryFn: () => listOptionalProducts(organization.id),
  })
  const [editing, setEditing] = useState<OptionalProductRow | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [kind, setKind] = useState<RentalChargeKind>('other')
  const [price, setPrice] = useState('')
  const [basis, setBasis] = useState<OptionalProductBasis>('per_rental')
  const [lifecycle, setLifecycle] = useState<OptionalProductLifecycle>('standard')
  const [taxIds, setTaxIds] = useState<readonly string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const activeTaxIds = useMemo(
    () => (taxes.data ?? []).filter((tax) => tax.archived_at === null).map((tax) => tax.tax_id),
    [taxes.data],
  )

  const save = useMutation({
    mutationFn: async () => {
      const unitPriceMinor = parseMoneyToMinor(price, organization.default_currency)
      if (!name.trim()) throw new Error('Enter a product name.')
      if (unitPriceMinor === null || unitPriceMinor <= 0)
        throw new Error('Enter a price above zero.')
      if (taxIds === null) throw new Error('Choose the applicable taxes or select No taxes.')
      if (kind === 'insurance' && lifecycle !== 'full_duration_protection') {
        throw new Error('Insurance products must use full-duration protection.')
      }
      if (lifecycle === 'full_duration_protection' && basis !== 'per_day') {
        throw new Error('Full-duration protection must use per-day pricing.')
      }
      return saveOptionalProduct({
        organizationId: organization.id,
        productId: editing?.id,
        name: name.trim(),
        description: description.trim() || null,
        chargeKind: kind,
        unitPriceMinor,
        currency: organization.default_currency,
        pricingBasis: basis,
        lifecycleClass: lifecycle,
        taxIds,
      })
    },
    onSuccess: async () => {
      setError(null)
      setEditing(null)
      setName('')
      setDescription('')
      setPrice('')
      setTaxIds(null)
      await client.invalidateQueries({ queryKey: productsKey(organization.id) })
    },
    onError: (failure) => setError(toErrorMessage(failure)),
  })
  const archive = useMutation({
    mutationFn: ({ productId, archived }: { productId: string; archived: boolean }) =>
      setOptionalProductArchived(productId, archived),
    onSuccess: () => client.invalidateQueries({ queryKey: productsKey(organization.id) }),
  })

  const beginEdit = (product: OptionalProductRow) => {
    setEditing(product)
    setName(product.name)
    setDescription(product.description ?? '')
    setKind(product.charge_kind)
    setPrice(
      formatMoney(product.unit_price_minor, product.currency, {
        locale: organization.locale,
        withoutSymbol: true,
      }),
    )
    setBasis(product.pricing_basis)
    setLifecycle(product.lifecycle_class)
    setTaxIds(product.tax_ids)
    setError(null)
  }
  const reset = () => {
    setEditing(null)
    setName('')
    setDescription('')
    setPrice('')
    setKind('other')
    setBasis('per_rental')
    setLifecycle('standard')
    setTaxIds(null)
    setError(null)
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Optional Products"
          description="Configure reusable rental extras once. Products are never added automatically."
        />
        <CardBody className="space-y-4">
          {query.isError ? <Alert tone="critical">Could not load Optional Products.</Alert> : null}
          {query.isLoading ? <p className="text-ink-subtle text-sm">Loading products…</p> : null}
          {!query.isLoading && (query.data ?? []).length === 0 ? (
            <div className="border-line text-ink-subtle flex items-center gap-3 rounded-md border border-dashed p-4 text-sm">
              <PackagePlus aria-hidden="true" className="size-5 shrink-0" />
              <span>
                No products configured yet. Add products your team offers during a rental.
              </span>
            </div>
          ) : null}
          {(query.data ?? []).map((product) => {
            return (
              <div
                key={product.id}
                className="border-line flex flex-wrap items-center gap-3 rounded-md border p-3"
              >
                <OptionalProductIcon
                  kind={
                    product.lifecycle_class === 'full_duration_protection'
                      ? 'insurance'
                      : product.charge_kind
                  }
                  aria-hidden="true"
                  className="text-brand-700 size-4 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-ink font-medium">{product.name}</div>
                  <div className="text-ink-subtle text-xs">
                    {CHARGE_KIND_LABELS[product.charge_kind]} ·{' '}
                    {formatMoney(product.unit_price_minor, product.currency, {
                      locale: organization.locale,
                    })}{' '}
                    {OPTIONAL_PRODUCT_BASIS_LABELS[product.pricing_basis]}
                    {' · '}
                    {product.tax_names.length ? product.tax_names.join(', ') : 'No tax'}
                    {isProtection(product) ? ' · Protection package' : ''}
                    {product.archived_at ? ' · Archived' : ' · Active'}
                  </div>
                </div>
                {canEdit ? (
                  <div className="flex gap-2">
                    {!product.archived_at && !isProtection(product) ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        leadingIcon={<Pencil />}
                        onClick={() => beginEdit(product)}
                      >
                        Edit
                      </Button>
                    ) : null}
                    {!product.archived_at && isProtection(product) && onManageProtection ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        leadingIcon={<ShieldCheck />}
                        onClick={onManageProtection}
                      >
                        Configure in Protection
                      </Button>
                    ) : null}
                    <Button
                      variant="secondary"
                      size="sm"
                      leadingIcon={product.archived_at ? <RotateCcw /> : <Archive />}
                      isLoading={archive.isPending}
                      onClick={() =>
                        archive.mutate({ productId: product.id, archived: !product.archived_at })
                      }
                    >
                      {product.archived_at ? 'Restore' : 'Archive'}
                    </Button>
                  </div>
                ) : null}
              </div>
            )
          })}
        </CardBody>
      </Card>

      {canEdit ? (
        <Card>
          <CardHeader
            title={editing ? `Edit ${editing.name}` : 'Add product'}
            description={`Prices use the agency currency (${organization.default_currency}) and are tax-exclusive.`}
          />
          <CardBody className="space-y-4">
            {error ? <Alert tone="critical">{error}</Alert> : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Product name">
                <Input
                  value={name}
                  maxLength={100}
                  onChange={(event) => setName(event.target.value)}
                />
              </Field>
              <Field label="Charge category">
                <Select
                  value={kind}
                  onChange={(event) => setKind(event.target.value as RentalChargeKind)}
                  options={CATALOGUE_CHARGE_KINDS.map((value) => ({
                    value,
                    label: CHARGE_KIND_LABELS[value],
                  }))}
                />
              </Field>
              <Field label="Description (optional)">
                <Input
                  value={description}
                  maxLength={500}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </Field>
              <Field label="Price">
                <Input
                  value={price}
                  inputMode="decimal"
                  placeholder="0.00"
                  onChange={(event) => setPrice(event.target.value)}
                />
              </Field>
              <Field label="Pricing basis">
                <Select
                  value={basis}
                  onChange={(event) => setBasis(event.target.value as OptionalProductBasis)}
                  options={Object.entries(OPTIONAL_PRODUCT_BASIS_LABELS).map(([value, label]) => ({
                    value,
                    label,
                  }))}
                />
              </Field>
              <Field
                label="Product lifecycle"
                hint="Protection is not created here. It is one record with its cover, its excess and its vehicles, written together under Protection and waivers."
              >
                <Select
                  value={lifecycle}
                  onChange={(event) => setLifecycle(event.target.value as OptionalProductLifecycle)}
                  options={[{ value: 'standard', label: 'Standard optional product' }]}
                />
              </Field>
            </div>
            <TaxSelectionControl
              selectedTaxIds={taxIds}
              onChange={setTaxIds}
              label="Product taxes"
              hint="These taxes are applied automatically when staff selects this product."
            />
            {taxes.isError || activeTaxIds.length === 0 ? (
              <p className="text-ink-subtle text-xs">
                No active taxes are configured. The product can be explicitly untaxed.
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              {editing ? (
                <Button variant="secondary" onClick={reset}>
                  Cancel edit
                </Button>
              ) : null}
              <Button
                onClick={() => save.mutate()}
                isLoading={save.isPending}
                disabled={!canEdit || taxIds === null}
              >
                {editing ? 'Save product' : 'Add product'}
              </Button>
            </div>
          </CardBody>
        </Card>
      ) : null}
    </div>
  )
}
