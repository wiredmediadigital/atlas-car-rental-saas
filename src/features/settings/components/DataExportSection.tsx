import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { useState } from 'react'

import { Alert, Button, Card, CardBody, CardHeader, useToast } from '@/components/ui'
import { useOrganization } from '@/features/workspace/workspace-context'
import { toErrorMessage } from '@/lib/supabase/errors'

import {
  agencyExportFilename,
  buildAgencyExport,
  fetchExportManifest,
  type ExportProgress,
} from '../data-export'

/**
 * P-7. Everything Pevvy holds about this agency, in one file.
 *
 * THREE THINGS THIS SCREEN HAS TO BE HONEST ABOUT.
 *
 *   * **What is in the file.** The manifest is read from the server before
 *     anything is downloaded, and shown with row counts, so an agency can see
 *     what it is about to get rather than discovering it afterwards.
 *   * **What is not.** The platform keeps its own commercial record —
 *     billing customers, subscriptions and webhook events — through an
 *     account closure. Those rows are listed here as retained, with their
 *     counts. An agency that has to be told about them by somebody else has
 *     been told too late.
 *   * **That it takes time.** A fleet with two years of contracts is tens of
 *     thousands of rows read a page at a time. The button reports which table
 *     it is on; a button that looks broken for ninety seconds is a button
 *     people press twice.
 *
 * The file never leaves the browser except to the agency's own disk. Nothing
 * is uploaded anywhere, and no third party is involved.
 */

export interface DataExportSectionProps {
  /** Reading your own data is an administrator's, as the database says. */
  canExport: boolean
}

export function DataExportSection({ canExport }: DataExportSectionProps) {
  const organization = useOrganization()
  const toast = useToast()
  const [progress, setProgress] = useState<ExportProgress | null>(null)
  const [error, setError] = useState<string | null>(null)

  const manifest = useQuery({
    queryKey: ['organization', organization.id, 'settings', 'export-manifest'],
    queryFn: () => fetchExportManifest(organization.id),
    enabled: canExport,
  })

  const rows = manifest.data ?? []
  const exported = rows.filter((row) => row.disposition === 'exported')
  const retained = rows.filter((row) => row.disposition === 'retained')
  const totalRows = exported.reduce((sum, row) => sum + Number(row.row_count), 0)
  const isBusy = progress !== null

  const download = async () => {
    setError(null)
    setProgress({ tableName: '', completed: 0, total: exported.length, rows: 0 })
    try {
      const document_ = await buildAgencyExport(organization.id, organization.name, {
        onProgress: setProgress,
      })
      const blob = new Blob([JSON.stringify(document_, null, 2)], {
        type: 'application/json',
      })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = agencyExportFilename(organization.slug ?? organization.name)
      link.click()
      URL.revokeObjectURL(url)

      if (document_.tables_that_changed_while_reading.length > 0) {
        toast.success(
          'Your data has been downloaded',
          `Some records changed while it was being read: ${document_.tables_that_changed_while_reading.join(', ')}. The file says so.`,
        )
      } else {
        toast.success('Your data has been downloaded')
      }
    } catch (cause) {
      const message = toErrorMessage(cause)
      setError(message)
      toast.error('The export did not finish', message)
    } finally {
      setProgress(null)
    }
  }

  if (!canExport) {
    return (
      <Alert tone="info" title="You have view-only access">
        Exporting the agency&rsquo;s data is an owner&rsquo;s and an administrator&rsquo;s. The
        database draws the same line.
      </Alert>
    )
  }

  return (
    <div className="space-y-5">
      <Alert tone="info" title="This is your data, and you can take it at any time">
        The file is assembled in your browser and saved to your own computer. Nothing is uploaded
        anywhere and no third party is involved. It is not gated on your subscription:
        <strong> reading your own records is never conditional on paying for Pevvy.</strong>
      </Alert>

      {error ? (
        <Alert tone="critical" title="The export did not finish">
          {error}
        </Alert>
      ) : null}

      <Card>
        <CardHeader
          title="Everything Pevvy holds about this agency"
          description="The same list the account closure deletes, so what you can take and what we remove cannot disagree."
          actions={
            <Button
              leadingIcon={<Download />}
              isLoading={isBusy}
              disabled={manifest.isPending || manifest.isError}
              onClick={() => void download()}
            >
              Download everything
            </Button>
          }
        />
        <CardBody className="space-y-4">
          {manifest.isPending ? (
            <p className="text-ink-subtle text-[0.8125rem]">Reading what there is…</p>
          ) : manifest.isError ? (
            <Alert tone="critical">The list of your data could not be read.</Alert>
          ) : (
            <>
              <p className="text-ink-muted text-[0.8125rem]">
                {totalRows.toLocaleString()} record{totalRows === 1 ? '' : 's'} across{' '}
                {exported.length} table{exported.length === 1 ? '' : 's'}, as JSON.
              </p>

              {isBusy ? (
                <p className="text-ink-muted text-[0.8125rem]" role="status">
                  Reading {progress.tableName || 'your records'} — {progress.completed} of{' '}
                  {progress.total} tables done.
                </p>
              ) : null}

              <details className="text-[0.8125rem]">
                <summary className="text-ink cursor-pointer font-medium">
                  What is in the file
                </summary>
                <ul className="divide-line mt-2 divide-y">
                  {exported
                    .filter((row) => Number(row.row_count) > 0)
                    .map((row) => (
                      <li key={row.table_name} className="flex justify-between gap-4 py-1">
                        <span className="text-ink-muted">{row.table_name}</span>
                        <span data-numeric="" className="text-ink tabular-nums">
                          {Number(row.row_count).toLocaleString()}
                        </span>
                      </li>
                    ))}
                </ul>
                <p className="text-ink-subtle mt-2 text-[0.75rem]">
                  Tables holding nothing are left out of this list and appear in the file as empty.
                  Credentials are never included: a stored provider secret is a reference to a vault
                  entry the browser cannot read, and it is removed from every row.
                </p>
              </details>
            </>
          )}
        </CardBody>
      </Card>

      {retained.length > 0 ? (
        <Card>
          <CardHeader
            title="What Pevvy keeps"
            description="These records survive an account closure. They are the platform's commercial record of its relationship with you, not your operational data."
          />
          <CardBody>
            <ul className="divide-line divide-y text-[0.8125rem]">
              {retained.map((row) => (
                <li key={row.table_name} className="flex justify-between gap-4 py-1">
                  <span className="text-ink-muted">{row.table_name}</span>
                  <span data-numeric="" className="text-ink tabular-nums">
                    {Number(row.row_count).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}
    </div>
  )
}
