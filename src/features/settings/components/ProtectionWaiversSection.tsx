import { useMemo, useState } from 'react'

import { Alert, Badge, Button, Card, CardBody, CardHeader } from '@/components/ui'
import { useOrganization } from '@/features/workspace/workspace-context'
import { formatMoney } from '@/lib/money/money'
import type { OptionalProductListRow } from '@/types/database'

import {
  PROTECTION_LIFECYCLE,
  classificationLabel,
  useOptionalProductsWithProtection,
} from '../protection-api'
import { ProtectionPackageForm } from './ProtectionPackageForm'

export interface ProtectionWaiversSectionProps {
  canEdit: boolean
}

/**
 * Protection packages, and what an agency says about them.
 *
 * A protection package is an ordinary optional product carrying
 * `lifecycle_class = 'full_duration_protection'`. Creating one, naming it,
 * pricing it, taxing it and archiving it all belong to Optional products; this
 * section configures the protection-specific attributes on top of it. There is
 * deliberately no "add package" button here — two places to create the same
 * record is how two screens end up disagreeing about what a product is.
 *
 * Three things this screen is careful about:
 *
 * - **It invents nothing.** No default excess, no sample conditions, no
 *   suggested exclusions. A figure or a sentence that Pevvy wrote would be read
 *   by a renter as a term the agency agreed to.
 * - **It does not claim to be an insurer, or that the agency is one.** The
 *   classification says what kind of arrangement a package is; whether an
 *   agency may lawfully sell it is the agency's own question.
 * - **It is configuration, not contract wording.** The damage clause stays in
 *   Contract terms, where the agency's other clauses live.
 */
export function ProtectionWaiversSection({ canEdit }: ProtectionWaiversSectionProps) {
  const organization = useOrganization()
  const query = useOptionalProductsWithProtection()
  const [editingId, setEditingId] = useState<string | null>(null)

  const packages = useMemo(
    () => (query.data ?? []).filter((row) => row.lifecycle_class === PROTECTION_LIFECYCLE),
    [query.data],
  )
  const active = packages.filter((row) => row.archived_at === null)
  const archived = packages.filter((row) => row.archived_at !== null)
  const editing = packages.find((row) => row.id === editingId) ?? null

  return (
    <div className="space-y-5">
      <Alert tone="info" title="Configuration here, contract wording in Contract terms">
        This section holds what a protection package <em>is</em>: how it is classified, the excess
        the renter keeps, the conditions and exclusions you write for it, and which vehicles it
        applies to. The damage clause printed on every contract stays under Contract terms, because
        it is the agency&rsquo;s wording for every hire rather than the terms of one package.
      </Alert>

      <Alert tone="caution" title="Pevvy is not an insurer, and does not assume you are one">
        A damage or theft waiver is a contractual agreement between the agency and the renter.
        Liability cover and personal accident cover are usually regulated insurance products, which
        in most places only a licensed seller may offer. Classifying a package here records what you
        say you sell; it is not advice that you may sell it, and Pevvy neither underwrites nor
        provides any of it. Nothing on this screen is supplied as legal wording — every word a
        renter reads is one you wrote.
      </Alert>

      {query.isError ? (
        <Alert tone="critical">The protection packages could not be loaded.</Alert>
      ) : null}

      {editing ? (
        <ProtectionPackageForm
          key={editing.id}
          product={editing}
          canEdit={canEdit}
          onClose={() => setEditingId(null)}
        />
      ) : null}

      <Card>
        <CardHeader
          title="Protection packages"
          description="Every optional product set to full-duration protection. More than one may be offered; a rental carries at most one."
        />
        <CardBody className="space-y-4">
          {query.isPending ? <p className="text-ink-subtle text-[0.8125rem]">Loading…</p> : null}

          {!query.isPending && active.length === 0 ? (
            <div className="space-y-2">
              <p className="text-ink-muted text-[0.8125rem]">
                No protection package is configured.
              </p>
              <p className="text-ink-subtle text-[0.75rem]">
                A package is an optional product with its lifecycle set to{' '}
                <strong>Full-duration protection</strong>. Create or change one under{' '}
                <strong>Optional products</strong>, then come back here to classify it and say what
                it covers.
              </p>
            </div>
          ) : null}

          {active.map((row) => (
            <PackageRow
              key={row.id}
              row={row}
              currency={organization.default_currency}
              canEdit={canEdit}
              onConfigure={() => setEditingId(row.id)}
            />
          ))}

          {archived.length > 0 ? (
            <details className="space-y-3">
              <summary className="cursor-pointer text-[0.8125rem] font-medium">
                Archived packages ({archived.length})
              </summary>
              <div className="space-y-4 pt-3">
                {archived.map((row) => (
                  <PackageRow
                    key={row.id}
                    row={row}
                    currency={organization.default_currency}
                    canEdit={canEdit}
                    onConfigure={() => setEditingId(row.id)}
                  />
                ))}
              </div>
            </details>
          ) : null}
        </CardBody>
      </Card>
    </div>
  )
}

function PackageRow({
  row,
  currency,
  canEdit,
  onConfigure,
}: {
  row: OptionalProductListRow
  currency: string
  canEdit: boolean
  onConfigure: () => void
}) {
  const isOffered = row.offered_at_checkout === true

  return (
    <div className="border-line space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[0.875rem] font-medium">{row.name}</span>
            {row.package_group ? <Badge tone="neutral">{row.package_group}</Badge> : null}
            {row.archived_at ? <Badge tone="neutral">Archived</Badge> : null}
          </div>
          <p className="text-ink-subtle text-[0.75rem]">
            {row.protection_classification
              ? classificationLabel(row.protection_classification)
              : 'Not classified'}
            {' · '}
            {formatMoney(row.unit_price_minor, currency)} per day
          </p>
        </div>

        {canEdit ? (
          <Button variant="secondary" size="sm" onClick={onConfigure}>
            Configure
          </Button>
        ) : null}
      </div>

      {/*
        The one fact that decides whether any of the rest matters. A package
        that is configured but not offered is inert, and the database will
        refuse a rental claiming it was sold — so saying "configured" without
        saying "offered" would be the screen telling a half-truth.
      */}
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={isOffered ? 'positive' : 'caution'}>
          {isOffered ? 'Offered at checkout' : 'Not offered at checkout'}
        </Badge>
        {row.vehicle_ids.length === 0 ? (
          <span className="text-ink-subtle text-[0.75rem]">Applies to the whole fleet</span>
        ) : (
          <span className="text-ink-subtle text-[0.75rem]">
            {row.vehicle_ids.length} vehicle{row.vehicle_ids.length === 1 ? '' : 's'}
          </span>
        )}
        {row.customer_excess_minor !== null ? (
          <span className="text-ink-subtle text-[0.75rem]">
            Excess {formatMoney(row.customer_excess_minor, currency)}
          </span>
        ) : (
          <span className="text-ink-subtle text-[0.75rem]">No excess recorded</span>
        )}
      </div>

      {!isOffered ? (
        <p className="text-ink-subtle text-[0.75rem]">
          Staff cannot sell this package until it is offered at checkout.
        </p>
      ) : null}

      {row.coverage_conditions === null && row.coverage_exclusions === null ? (
        <p className="text-ink-subtle text-[0.75rem]">
          No coverage conditions or exclusions have been written yet.
        </p>
      ) : null}
    </div>
  )
}
