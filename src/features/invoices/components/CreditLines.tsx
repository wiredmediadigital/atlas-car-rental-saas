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
  const [reason, setReason] = useState('')
  const [plan, setPlan] = useState<CreditPlan>()
  const [problem, setProblem] = useState('')
  const [ready, setReady] = useState(false)
  const [revision, setRevision] = useState(0)
  const submitting = useRef(false)
  const attempt = useRef<{ body: string; key: string } | null>(null)
  const cash = (n: number) => formatMoney(n, invoice.currency)
  const lines = Object.keys(draft).length
    ? Object.fromEntries(
        Object.entries(draft).map(([id, amount]) => [
          id,
          parseMoneyToMinor(amount, invoice.currency) ?? 0,
        ]),
      )
    : null
  const serialized = JSON.stringify(lines)
  useEffect(() => {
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
  }, [invoice.id, serialized, revision])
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
    if (!plan || !ready || pending || submitting.current || !reason.trim()) return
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
        {plan?.available.length === 0
          ? 'Line amounts cannot be allocated from this invoice. A full credit is permitted only when the original tax detail is documented; if that is unclear, stop and review before issuing.'
          : 'Choose charges and enter net amounts before tax. To credit everything left, keep all charges unselected and review the full-credit preview below.'}
      </p>
      {plan?.available.length === 0 && (
        <p role="note">Only the complete remaining amount is available for this correction.</p>
      )}
      {plan?.available.map((line) => {
        const id = line.line_item_id
        return (
          <div key={id} className="space-y-2 rounded-md border p-3">
            <strong>{line.description}</strong>
            <p>
              Original net {cash(line.original_minor)} · Remaining net {cash(line.remaining_minor)}
            </p>
            <p>
              {line.components
                .map((c) => c.display_name + ' ' + formatTaxRatePpm(c.rate_ppm ?? 0))
                .join(', ') || 'No tax selected'}
            </p>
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
                    <Button size="sm" variant="ghost" disabled={pending} onClick={() => change(id)}>
                      Remove
                    </Button>
                  )}
                </div>
                <Field label={'Net credit for ' + line.description}>
                  <Input
                    inputMode="decimal"
                    disabled={pending}
                    value={draft[id] ?? ''}
                    onChange={(e) => change(id, e.target.value || undefined)}
                  />
                </Field>
              </>
            )}
          </div>
        )
      })}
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
      ) : !ready ? (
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
          disabled={!ready || !reason.trim() || pending}
          isLoading={pending}
          onClick={() => void issue()}
        >
          {plan?.available.length === 0 ? 'Issue full credit note' : 'Issue credit note'}
        </Button>
      </div>
    </div>
  )
}
