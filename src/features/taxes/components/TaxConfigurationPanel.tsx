import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { Alert, Button, Card, CardBody, CardHeader, Field, Input, useToast } from '@/components/ui'
import { useOrganization } from '@/features/workspace/workspace-context'
import { toErrorMessage } from '@/lib/supabase/errors'

import {
  archiveOrganizationTax,
  createOrganizationTax,
  listOrganizationTaxes,
  updateOrganizationTax,
} from '../api'
import { formatTaxRatePpm, parseTaxRatePpm } from '../precision'

const key = (organizationId: string) =>
  ['organization', organizationId, 'tax-configuration'] as const

export function TaxConfigurationPanel({ canEdit }: { canEdit: boolean }) {
  const organization = useOrganization()
  const queryClient = useQueryClient()
  const toast = useToast()
  const query = useQuery({
    queryKey: key(organization.id),
    queryFn: () => listOrganizationTaxes(organization.id),
  })
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [rate, setRate] = useState('')
  const [registration, setRegistration] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editRate, setEditRate] = useState('')
  const [editRegistration, setEditRegistration] = useState('')
  const [error, setError] = useState<string | null>(null)

  const refresh = () => queryClient.invalidateQueries({ queryKey: key(organization.id) })
  const create = useMutation({
    mutationFn: () => {
      const ratePpm = parseTaxRatePpm(rate)
      if (!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(code.trim()))
        throw new Error('Use a lowercase tax code such as vat.')
      if (!name.trim()) throw new Error('Enter the name shown on documents.')
      if (ratePpm === null)
        throw new Error('Enter a percentage with up to four decimal places, such as 9.975.')
      return createOrganizationTax({
        organizationId: organization.id,
        taxCode: code,
        displayName: name,
        ratePpm,
        registrationIdentifier: registration,
      })
    },
    onSuccess: async () => {
      setCode('')
      setName('')
      setRate('')
      setRegistration('')
      setError(null)
      await refresh()
      toast.success('Tax definition added', 'Its immutable version is now recorded.')
    },
    onError: (failure) => {
      setError(toErrorMessage(failure))
      toast.error('Could not add tax', toErrorMessage(failure))
    },
  })
  const archive = useMutation({
    mutationFn: archiveOrganizationTax,
    onSuccess: refresh,
    onError: (failure) => setError(toErrorMessage(failure)),
  })
  const update = useMutation({
    mutationFn: () => {
      const ratePpm = parseTaxRatePpm(editRate)
      if (!editingId || !editName.trim() || ratePpm === null)
        throw new Error('Enter a name and an exact percentage rate.')
      return updateOrganizationTax({
        taxId: editingId,
        displayName: editName,
        ratePpm,
        registrationIdentifier: editRegistration,
      })
    },
    onSuccess: async () => {
      setEditingId(null)
      setError(null)
      await refresh()
      toast.success('Tax definition updated', 'A new immutable version was recorded.')
    },
    onError: (failure) => setError(toErrorMessage(failure)),
  })
  const rows = query.data ?? []
  const status = rows[0]

  return (
    <Card>
      <CardHeader
        title="Tax configuration"
        description="Agency-owned definitions with exact rates, registration identifiers and immutable history."
      />
      <CardBody className="space-y-5">
        {status?.transaction_block_reason ? (
          <Alert tone="info" title="Rental entry is held at the B1 boundary">
            {status.transaction_block_reason}
          </Alert>
        ) : null}
        {query.isError ? <Alert tone="critical">{toErrorMessage(query.error)}</Alert> : null}
        {error ? <Alert tone="critical">{error}</Alert> : null}
        <div className="space-y-3">
          {rows
            .filter((row) => !row.archived_at)
            .map((row) => (
              <div
                key={row.tax_id}
                className="border-line flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
              >
                {editingId === row.tax_id ? (
                  <div className="grid w-full gap-3 md:grid-cols-3">
                    <Input
                      value={editName}
                      onChange={(event) => setEditName(event.target.value)}
                      aria-label="Tax name"
                    />
                    <Input
                      value={editRate}
                      onChange={(event) => setEditRate(event.target.value)}
                      inputMode="decimal"
                      aria-label="Tax rate"
                    />
                    <Input
                      value={editRegistration}
                      onChange={(event) => setEditRegistration(event.target.value)}
                      aria-label="Registration identifier"
                    />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        onClick={() => update.mutate()}
                        disabled={update.isPending}
                      >
                        Save version
                      </Button>
                      <Button type="button" variant="secondary" onClick={() => setEditingId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <p className="font-medium">
                        {row.display_name} <span className="text-muted">({row.tax_code})</span>
                      </p>
                      <p className="text-muted text-sm">
                        {formatTaxRatePpm(row.rate_ppm)}
                        {row.registration_identifier ? ` · ${row.registration_identifier}` : ''} ·
                        version {row.version}
                      </p>
                    </div>
                    {canEdit ? (
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => {
                            setEditingId(row.tax_id)
                            setEditName(row.display_name)
                            setEditRate(String(row.rate_ppm / 10000))
                            setEditRegistration(row.registration_identifier ?? '')
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => archive.mutate(row.tax_id)}
                          disabled={archive.isPending}
                        >
                          Archive
                        </Button>
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            ))}
          {!rows.some((row) => !row.archived_at) ? (
            <p className="text-muted text-sm">
              No tax is configured. New charges remain untaxed until you add one.
            </p>
          ) : null}
        </div>
        {canEdit ? (
          <div className="border-line grid gap-3 rounded-lg border p-4 md:grid-cols-2">
            <Field label="Tax code" hint="Stable lowercase identifier.">
              <Input
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder="vat"
              />
            </Field>
            <Field label="Name" hint="Shown on documents.">
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="VAT"
              />
            </Field>
            <Field label="Rate" hint="Exact percentage; 9.975 is preserved.">
              <Input
                value={rate}
                inputMode="decimal"
                onChange={(event) => setRate(event.target.value)}
                placeholder="9.975"
              />
            </Field>
            <Field label="Registration identifier" hint="Optional agency registration number.">
              <Input
                value={registration}
                onChange={(event) => setRegistration(event.target.value)}
              />
            </Field>
            <div>
              <Button type="button" onClick={() => create.mutate()} disabled={create.isPending}>
                Add tax
              </Button>
            </div>
          </div>
        ) : null}
      </CardBody>
    </Card>
  )
}
