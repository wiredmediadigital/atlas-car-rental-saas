import { useEffect, useState, useRef } from 'react'
import { Alert, Button, Field, Input } from '@/components/ui'
import { formatMoney, parseMoneyToMinor, minorToDecimalString } from '@/lib/money/money'
import { formatTaxRatePpm } from '@/features/taxes/precision'
import { toErrorMessage } from '@/lib/supabase/errors'
import { previewCredit, type CreditPlan, type InvoiceRow, type CreditInvoiceInput } from '../api'

export function CreditLines({
  invoice,
  onIssue,
  pending,
  onClose,
}: {
  invoice: InvoiceRow
  onIssue: (input: CreditInvoiceInput) => Promise<void>
  pending: boolean
  onClose: () => void
}) {
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [scope, setScope] = useState<'selected' | 'remaining'>('remaining')
  const [reason, setReason] = useState('')
  const [plan, setPlan] = useState<CreditPlan>()
  const [problem, setProblem] = useState('')
  const [ready, setReady] = useState(false)
  const [revision, setRevision] = useState(0)
  const submitting = useRef(false)
  const attempt = useRef<{ body: string; key: string } | null>(null)
  const cash = (n: number) => formatMoney(n, invoice.currency)
  const lines =
    scope === 'selected' && Object.keys(draft).length > 0
      ? Object.fromEntries(
          Object.entries(draft).map(([id, amount]) => [
            id,
            parseMoneyToMinor(amount, invoice.currency) ?? 0,
          ]),
        )
      : null
  const serialized = JSON.stringify(lines)
  useEffect(() => {
    if (scope === 'selected' && Object.keys(draft).length === 0) {
      return
    }
    let live = true
    const timer = setTimeout(() => {
      previewCredit(invoice.id, JSON.parse(serialized) as Record<string, number> | null)
        .then((data) => {
          if (live) {
            setPlan(data)
            setReady(true)
          }
        })
        .catch((error) => {
          if (live) setProblem(toErrorMessage(error))
        })
    }, 160)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [invoice.id, serialized, revision, scope, draft])
  function change(id: string, amount?: string) {
    const next = { ...draft }
    if (amount === undefined) delete next[id]
    else next[id] = amount
    setReady(false)
    setProblem('')
    setRevision((v) => v + 1)
    setDraft(next)
  }
  async function issue() {
    if (
      !plan ||
      !ready ||
      (scope === 'selected' && Object.keys(draft).length === 0) ||
      pending ||
      submitting.current ||
      !reason.trim()
    )
      return
    submitting.current = true
    const body = JSON.stringify([serialized, reason, plan.previous_minor])
    if (attempt.current?.body !== body) attempt.current = { body, key: crypto.randomUUID() }
    try {
      await onIssue({
        invoiceId: invoice.id,
        reason,
        amountMinor: null,
        idempotencyKey: attempt.current.key,
        allocation: { lines, previous: plan.previous_minor },
      })
    } catch (error) {
      setProblem(toErrorMessage(error))
      setReady(false)
    } finally {
      submitting.current = false
    }
  }
  return (
    <div className="space-y-3 text-sm">
      <p>
        {invoice.document_number} · Original {cash(invoice.total_minor)} · Credited{' '}
        {cash(plan?.previous_minor ?? invoice.credited_minor ?? 0)} · Remaining{' '}
        {cash(invoice.total_minor - (plan?.previous_minor ?? invoice.credited_minor ?? 0))}
      </p>
      <p>
        {scope === 'selected'
          ? 'Choose original charges and enter the net amount to credit for each.'
          : plan?.available.length === 0
            ? 'Line amounts cannot be allocated from this invoice. A full credit is permitted only when the original tax detail is documented; if that is unclear, stop and review before issuing.'
            : 'Credit the entire remaining invoice amount using its original frozen tax facts.'}
      </p>
      <fieldset className="space-y-2">
        <legend className="text-ink text-xs font-medium">Credit scope</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <label className="text-ink inline-flex items-center gap-2 text-xs">
            <input
              type="radio"
              name={`credit-scope-${invoice.id}`}
              value="selected"
              checked={scope === 'selected'}
              onChange={() => {
                setScope('selected')
                setDraft({})
                setReady(false)
                setRevision((value) => value + 1)
              }}
              className="accent-brand-600 size-4"
            />
            Selected charges
          </label>
          <label className="text-ink inline-flex items-center gap-2 text-xs">
            <input
              type="radio"
              name={`credit-scope-${invoice.id}`}
              value="remaining"
              checked={scope === 'remaining'}
              onChange={() => {
                setScope('remaining')
                setDraft({})
                setReady(false)
                setRevision((value) => value + 1)
              }}
              className="accent-brand-600 size-4"
            />
            Entire remaining invoice
          </label>
        </div>
      </fieldset>
      {scope === 'remaining' && plan?.available.length === 0 && (
        <p role="note">Only the complete remaining amount is available for this correction.</p>
      )}
      {scope === 'selected' &&
        plan?.available.map((line) => {
          const id = line.line_item_id
          return (
            <div
              key={id}
              className="border-line grid gap-2 border-b py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
            >
              <div className="min-w-0">
                <strong className="text-ink">{line.description}</strong>
                <p className="text-ink-subtle text-xs">
                  Original net {cash(line.original_minor)} · Remaining net{' '}
                  {cash(line.remaining_minor)}
                </p>
                <p className="text-ink-subtle text-xs">
                  {line.components
                    .map((c) => c.display_name + ' ' + formatTaxRatePpm(c.rate_ppm ?? 0))
                    .join(', ') || 'No tax selected'}
                </p>
              </div>
              {line.remaining_minor > 0 && (
                <>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={pending}
                      onClick={() =>
                        change(id, minorToDecimalString(line.remaining_minor, invoice.currency))
                      }
                    >
                      Full line
                    </Button>
                    {id in draft && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={pending}
                        onClick={() => change(id)}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                  <Field label="Net credit" className="sm:w-40">
                    <Input
                      inputMode="decimal"
                      disabled={pending}
                      value={draft[id] ?? ''}
                      aria-label={`Net credit for ${line.description}`}
                      onChange={(e) => change(id, e.target.value || undefined)}
                    />
                  </Field>
                </>
              )}
            </div>
          )
        })}
      {scope === 'selected' && Object.keys(draft).length === 0 ? (
        <p className="text-ink-subtle text-xs">Select a charge to preview a partial credit.</p>
      ) : null}
      {problem ? (
        <Alert tone="critical">
          {problem}{' '}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setProblem('')
              setReady(false)
              setRevision((v) => v + 1)
            }}
          >
            Refresh
          </Button>
        </Alert>
      ) : scope === 'selected' && Object.keys(draft).length === 0 ? null : !ready ? (
        <p role="status">Checking remaining credit…</p>
      ) : (
        plan && (
          <div aria-live="polite">
            <p>Net credit {cash(plan.net_minor)}</p>
            {plan.allocations.flatMap((l) =>
              l.components.map((c, i) => (
                <p key={l.line_item_id + '-' + i}>
                  {l.description} · {c.display_name} {formatTaxRatePpm(c.rate_ppm ?? 0)} ·{' '}
                  {cash(c.tax_minor ?? 0)}
                </p>
              )),
            )}
            <p>Total tax {cash(plan.tax_minor)}</p>
            <strong>Gross credit {cash(plan.gross_minor)}</strong>
            {plan.settlement_preview ? (
              <div className="border-line mt-2 space-y-1 border-t pt-2" aria-live="polite">
                <p>
                  Revised customer obligation{' '}
                  {cash(plan.settlement_preview.revised_obligation_minor)}
                </p>
                <p>Outstanding after credit {cash(plan.settlement_preview.outstanding_minor)}</p>
                {plan.settlement_preview.customer_credit_minor > 0 ? (
                  <p>
                    Available customer credit {cash(plan.settlement_preview.customer_credit_minor)}.
                    Refund or keep on account separately.
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        )
      )}
      <Field label="Reason" hint="Printed on the credit note.">
        <Input
          value={reason}
          disabled={pending}
          maxLength={500}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        <Button
          variant="primary"
          disabled={
            !plan ||
            !ready ||
            (scope === 'selected' && Object.keys(draft).length === 0) ||
            !reason.trim() ||
            pending
          }
          isLoading={pending}
          onClick={() => void issue()}
        >
          {scope === 'remaining' ? 'Credit entire remaining invoice' : 'Issue selected credit'}
        </Button>
      </div>
    </div>
  )
}
