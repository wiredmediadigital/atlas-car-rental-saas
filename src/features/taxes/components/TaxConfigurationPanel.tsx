import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  Dialog,
  DialogContent,
  Field,
  Input,
  useToast,
} from '@/components/ui'
import { useOrganization } from '@/features/workspace/workspace-context'
import { toErrorMessage } from '@/lib/supabase/errors'

import {
  archiveOrganizationTax,
  createOrganizationTax,
  restoreOrganizationTax,
  updateOrganizationTax,
} from '../api'
import { formatTaxRatePpm, parseTaxRatePpm } from '../precision'
import { taxConfigurationQueryKey, useOrganizationTaxes, useTaxDependents } from '../queries'

export function TaxConfigurationPanel({ canEdit }: { canEdit: boolean }) {
  const organization = useOrganization()
  const queryClient = useQueryClient()
  const toast = useToast()
  const query = useOrganizationTaxes()
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [rate, setRate] = useState('')
  const [registration, setRegistration] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editRate, setEditRate] = useState('')
  const [editRegistration, setEditRegistration] = useState('')
  const [error, setError] = useState<string | null>(null)
  /*
   * W2-F03. Archiving used to fire on the click. A tax that active optional
   * products still carry takes all of them down with it, and nothing said so
   * beforehand -- which is the failure this whole remediation started from.
   */
  const [archiving, setArchiving] = useState<{ id: string; name: string } | null>(null)
  const dependents = useTaxDependents(archiving?.id ?? null)
  const [fieldErrors, setFieldErrors] = useState<{ code?: string; name?: string; rate?: string }>(
    {},
  )

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: taxConfigurationQueryKey(organization.id) })
  const create = useMutation({
    mutationFn: () => {
      const ratePpm = parseTaxRatePpm(rate)
      if (ratePpm === null) throw new Error('Enter a valid percentage.')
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
      setFieldErrors({})
      await refresh()
      toast.success('Tax added')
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
      toast.success('Tax updated')
    },
    onError: (failure) => setError(toErrorMessage(failure)),
  })
  const restore = useMutation({
    mutationFn: restoreOrganizationTax,
    onSuccess: refresh,
    onError: (failure) => setError(toErrorMessage(failure)),
  })
  const rows = query.data ?? []
  const submitCreate = () => {
    const problems = {
      ...(!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(code.trim())
        ? { code: 'Enter a lowercase code, such as vat.' }
        : {}),
      ...(!name.trim() ? { name: 'Enter a tax name.' } : {}),
      ...(parseTaxRatePpm(rate) === null
        ? { rate: 'Enter a valid percentage, such as 9.975.' }
        : {}),
    }
    const existing = rows.find((row) => row.tax_code === code.trim())
    if (existing)
      problems.code = existing.archived_at
        ? 'This code belongs to an archived tax. Restore it to use this code.'
        : 'This code is already in use. Edit the existing tax instead.'
    setFieldErrors(problems)
    if (Object.keys(problems).length) return
    create.mutate()
  }

  return (
    <Card>
      <CardHeader title="Tax configuration" description="Set the taxes your agency charges." />
      <CardBody className="space-y-5">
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
                        Save changes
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
                        {row.registration_identifier ? ` · ${row.registration_identifier}` : ''}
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
                          onClick={() => setArchiving({ id: row.tax_id, name: row.display_name })}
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
        {rows.some((row) => row.archived_at) ? (
          <details className="space-y-3">
            <summary className="cursor-pointer font-medium">Archived taxes</summary>
            {rows
              .filter((row) => row.archived_at)
              .map((row) => (
                <div
                  key={row.tax_id}
                  className="border-line flex items-center justify-between rounded-lg border p-3"
                >
                  <span>
                    {row.display_name} ({row.tax_code}) · {formatTaxRatePpm(row.rate_ppm)}
                  </span>
                  {canEdit ? (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => restore.mutate(row.tax_id)}
                      disabled={restore.isPending}
                    >
                      Restore
                    </Button>
                  ) : null}
                </div>
              ))}
          </details>
        ) : null}
        {canEdit ? (
          <div className="border-line grid gap-3 rounded-lg border p-4 md:grid-cols-2">
            <Field label="Tax code" hint="A short code used to find this tax.">
              <Input
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder="vat"
                aria-invalid={Boolean(fieldErrors.code)}
              />
              {fieldErrors.code ? (
                <span className="text-critical-600 text-sm">{fieldErrors.code}</span>
              ) : null}
            </Field>
            <Field label="Name" hint="Shown on documents.">
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="VAT"
                aria-invalid={Boolean(fieldErrors.name)}
              />
              {fieldErrors.name ? (
                <span className="text-critical-600 text-sm">{fieldErrors.name}</span>
              ) : null}
            </Field>
            <Field label="Rate" hint="Exact percentage; 9.975 is preserved.">
              <Input
                value={rate}
                inputMode="decimal"
                onChange={(event) => setRate(event.target.value)}
                placeholder="9.975"
                aria-invalid={Boolean(fieldErrors.rate)}
              />
              {fieldErrors.rate ? (
                <span className="text-critical-600 text-sm">{fieldErrors.rate}</span>
              ) : null}
            </Field>
            <Field label="Registration number" hint="Optional.">
              <Input
                value={registration}
                onChange={(event) => setRegistration(event.target.value)}
              />
            </Field>
            <div>
              <Button type="button" onClick={submitCreate} disabled={create.isPending}>
                Add tax
              </Button>
            </div>
          </div>
        ) : null}
      </CardBody>

      <Dialog open={archiving !== null} onOpenChange={(open) => !open && setArchiving(null)}>
        <DialogContent
          title={`Archive ${archiving?.name ?? 'this tax'}?`}
          description="Archiving retires a tax. Anything that still carries it stops working until it is corrected."
          size="md"
          footer={
            <>
              <Button variant="secondary" onClick={() => setArchiving(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                isLoading={archive.isPending}
                disabled={dependents.isPending}
                onClick={() => {
                  if (!archiving) return
                  archive.mutate(archiving.id)
                  setArchiving(null)
                }}
              >
                Archive it
              </Button>
            </>
          }
        >
          {dependents.isPending ? (
            <p className="text-ink-muted text-sm">Checking what carries this tax…</p>
          ) : dependents.isError ? (
            <Alert tone="caution" title="Could not check what carries this tax">
              Archive it only if you are sure nothing depends on it. Anything that does will stop
              working until its tax is corrected.
            </Alert>
          ) : (dependents.data ?? []).filter((row) => !row.isArchived).length > 0 ? (
            <Alert tone="caution" title="Optional products carry this tax">
              <p>
                These products will stop being addable to a rental until each one is edited to use
                an active tax, set to no tax, or until this tax is restored:
              </p>
              <ul className="mt-2 list-disc ps-5">
                {(dependents.data ?? [])
                  .filter((row) => !row.isArchived)
                  .map((row) => (
                    <li key={row.optionalProductId}>{row.optionalProductName}</li>
                  ))}
              </ul>
            </Alert>
          ) : (
            <p className="text-ink-muted text-sm">
              No active optional product carries this tax. Archiving it affects nothing that is in
              use.
            </p>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  )
}
