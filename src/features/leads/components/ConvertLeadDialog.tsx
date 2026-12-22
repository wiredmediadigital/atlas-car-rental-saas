import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { Alert, Button, Dialog, DialogContent, Field, Input } from '@/components/ui'
import { TaxSelectionControl } from '@/features/taxes/components/TaxSelectionControl'
import { useCustomerList } from '@/features/customers/queries'
import { findDuplicates } from '@/features/customers/api'
import { useOrganization, useRole } from '@/features/workspace/workspace-context'
import { hasMinRole } from '@/lib/authz/permissions'
import { formatMoney } from '@/lib/money/money'
import { toErrorMessage } from '@/lib/supabase/errors'

import { convertLead, fetchCurrentDailyRate, type ConvertedLead, type Lead } from '../api'

/** The warning's words, named so the test can ask for them exactly. */
export const DRIFT_LABEL = 'The daily rate has changed since this request'

export interface ConvertLeadDialogProps {
  lead: Lead
  open: boolean
  onOpenChange: (open: boolean) => void
  onConverted: (result: ConvertedLead) => void
}

/** Splits on the last space, the same way the database does, so the fields agree. */
function splitName(fullName: string): { first: string; last: string } {
  const trimmed = fullName.trim()
  const at = trimmed.lastIndexOf(' ')
  if (at === -1) return { first: trimmed, last: '' }
  return { first: trimmed.slice(0, at), last: trimmed.slice(at + 1) }
}

/**
 * Turning a request into business.
 *
 * TWO PRICES, BOTH SHOWN. The lead carries what the renter was quoted; the
 * rental will be priced from the vehicle as it stands today. When they differ,
 * staff see both figures and the difference before they press anything. An
 * estimate from three weeks ago is not a price the agency is bound by, and
 * silently honouring it -- or silently replacing it -- are both worse than
 * saying so and letting a person decide.
 *
 * The name is split into two fields because the database splits on the last
 * space, which is wrong for a great many names. This is where somebody fixes
 * it, before a customer record exists with the wrong surname.
 */
export function ConvertLeadDialog({
  lead,
  open,
  onOpenChange,
  onConverted,
}: ConvertLeadDialogProps) {
  const parsed = splitName(lead.fullName)
  const [firstName, setFirstName] = useState(parsed.first)
  const [lastName, setLastName] = useState(parsed.last)
  const [email, setEmail] = useState(lead.email)
  const [customerSearch, setCustomerSearch] = useState(lead.email)
  const [existingCustomerId, setExistingCustomerId] = useState<string | null>(null)
  const [restrictedApprovalReason, setRestrictedApprovalReason] = useState('')
  const [differentPersonReason, setDifferentPersonReason] = useState('')
  const [taxIds, setTaxIds] = useState<readonly string[] | null>(null)
  const role = useRole()
  const organization = useOrganization()
  const matches = useCustomerList(
    { search: customerSearch, pageSize: 6 },
    { enabled: open && customerSearch.trim().length >= 2 },
  )
  const identityMatches = useQuery({
    queryKey: [
      'organization',
      organization.id,
      'lead-conversion-identity',
      lead.id,
      email,
      lead.phoneE164,
    ],
    queryFn: () =>
      findDuplicates({
        organizationId: organization.id,
        email,
        phone: lead.phoneE164,
      }),
    enabled: open && Boolean(lead.phoneE164),
    retry: false,
    staleTime: 10_000,
  })
  const selectedCustomer = matches.data?.rows.find((row) => row.customer_id === existingCustomerId)

  const [currentRate, setCurrentRate] = useState<number | null>(null)
  const [isConverting, setIsConverting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let current = true
    void fetchCurrentDailyRate(lead.vehicleId)
      .then((rate) => {
        if (current && rate !== null) setCurrentRate(rate.dailyRateMinor)
      })
      .catch(() => {
        // The dialog still works without the comparison; it simply cannot warn.
      })
    return () => {
      current = false
    }
  }, [open, lead.vehicleId])

  const hasDrifted = currentRate !== null && currentRate !== lead.dailyRateMinor
  const projectedTotal = (currentRate ?? lead.dailyRateMinor) * lead.billableDays
  const selectedEligibility = selectedCustomer?.eligibility_state ?? 'can_rent'
  const isDoNotRent = existingCustomerId !== null && selectedEligibility === 'do_not_rent'
  const isRestricted = existingCustomerId !== null && selectedEligibility === 'restricted'
  const mayApproveRestricted = hasMinRole(role, 'manager')
  const validApproval =
    !isRestricted || (mayApproveRestricted && restrictedApprovalReason.trim().length >= 3)
  const hasVerifiedNewCustomerPhone = Boolean(lead.phoneCountryCode && lead.phoneE164)
  const differentPersonDecisions = (identityMatches.data ?? []).flatMap((match) => {
    const decisions: {
      matched_customer_id: string
      match_kind: 'email' | 'phone'
      reason: string
    }[] = []
    if (match.match_reason.includes('Same email address')) {
      decisions.push({
        matched_customer_id: match.customer_id,
        match_kind: 'email',
        reason: differentPersonReason.trim(),
      })
    }
    if (match.match_reason.includes('Same phone number')) {
      decisions.push({
        matched_customer_id: match.customer_id,
        match_kind: 'phone',
        reason: differentPersonReason.trim(),
      })
    }
    return decisions
  })
  const identityReady =
    !hasVerifiedNewCustomerPhone || (!identityMatches.isLoading && !identityMatches.isError)
  const hasIdentityMatches = differentPersonDecisions.length > 0
  const validIdentityDecision =
    !hasIdentityMatches || differentPersonDecisions.every((decision) => decision.reason.length >= 3)

  async function convert() {
    if (taxIds === null) return
    setError(null)
    setIsConverting(true)
    try {
      const overrides = {
        first_name: firstName,
        last_name: lastName,
        email,
        identity_decisions: existingCustomerId === null ? differentPersonDecisions : [],
      }
      const result = await convertLead(lead.id, overrides, taxIds, {
        existingCustomerId,
        restrictedApprovalReason: restrictedApprovalReason.trim() || null,
      })
      onConverted(result)
    } catch (caught) {
      /*
       * The database's sentence, shown as written. "That vehicle is no longer
       * free for those dates" is exactly what a staff member needs to know,
       * and inventing a friendlier version would lose the one fact in it.
       */
      setError(toErrorMessage(caught))
      setIsConverting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Convert this request"
        description={`${lead.vehicleLabel} · ${lead.reference}`}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={isConverting}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => void convert()}
              isLoading={isConverting}
              /* A second press would be a second rental, and the car can only
                 be let once. The database locks the lead as well. */
              disabled={
                isConverting ||
                taxIds === null ||
                isDoNotRent ||
                !validApproval ||
                (existingCustomerId === null &&
                  (!hasVerifiedNewCustomerPhone || !identityReady || !validIdentityDecision))
              }
            >
              Create customer and rental
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {error === null ? null : <Alert tone="critical">{error}</Alert>}

          {hasDrifted ? (
            <Alert tone="caution">
              <p className="font-medium">{DRIFT_LABEL}</p>
              <p className="text-[0.8125rem]">
                Quoted {formatMoney(lead.dailyRateMinor, lead.currency)} per day, now{' '}
                {formatMoney(currentRate, lead.currency)}. The daily portion at today&rsquo;s rate
                is {formatMoney(projectedTotal, lead.currency)} before tax for {lead.billableDays}{' '}
                days. The original estimate before tax was{' '}
                {formatMoney(lead.quotedTotalMinor, lead.currency)}.
              </p>
            </Alert>
          ) : (
            <p className="text-ink-muted text-sm">
              {formatMoney(projectedTotal, lead.currency)} before tax for {lead.billableDays} days,
              {projectedTotal === lead.quotedTotalMinor
                ? 'the same as quoted.'
                : 'using the daily rate alone. The original estimate before tax was ' +
                  formatMoney(lead.quotedTotalMinor, lead.currency) +
                  '.'}
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First name" required>
              <Input value={firstName} onChange={(event) => setFirstName(event.target.value)} />
            </Field>
            <Field
              label="Last name"
              hint="The request held one name; check it was split where it should be."
            >
              <Input value={lastName} onChange={(event) => setLastName(event.target.value)} />
            </Field>
            <Field label="Email" required>
              <Input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </Field>
            <Field
              label="Request telephone"
              hint={
                lead.phoneCountryCode && lead.phoneE164
                  ? 'Country-validated when the request was submitted.'
                  : 'This legacy request has no validated phone identity.'
              }
            >
              <Input type="tel" value={lead.phone ?? ''} disabled />
            </Field>
          </div>

          <section
            className="border-line bg-surface-muted rounded-md border p-3"
            aria-label="Customer identity review"
          >
            <Field
              label="Find an existing customer"
              hint="Review possible matches and reuse the correct agency record. Matching does not merge records."
            >
              <Input
                value={customerSearch}
                onChange={(event) => {
                  setCustomerSearch(event.target.value)
                  setExistingCustomerId(null)
                }}
                placeholder="Name, email or telephone"
              />
            </Field>
            {existingCustomerId === null ? (
              <div className="mt-2 space-y-1" role="listbox" aria-label="Customer matches">
                {(matches.data?.rows ?? []).map((customer) => (
                  <button
                    key={customer.customer_id}
                    type="button"
                    role="option"
                    aria-selected={false}
                    className="border-line bg-surface focus-visible:ring-brand w-full rounded-md border px-3 py-2 text-left text-sm focus-visible:outline-none focus-visible:ring-2"
                    onClick={() => setExistingCustomerId(customer.customer_id)}
                  >
                    <span className="block font-medium">{customer.display_name}</span>
                    <span className="text-ink-muted block text-xs">
                      {customer.email ?? customer.phone ?? 'Contact details unavailable'}
                    </span>
                    <span className="text-ink-muted block text-xs">
                      Eligibility: {customer.eligibility_state ?? 'Can rent'}
                    </span>
                  </button>
                ))}
                {matches.isFetching ? (
                  <p className="text-ink-muted mt-2 text-xs">Searching agency customers…</p>
                ) : null}
                {customerSearch.trim().length >= 2 &&
                !matches.isFetching &&
                (matches.data?.rows.length ?? 0) === 0 ? (
                  <p className="text-ink-muted mt-2 text-xs">No matching customer found.</p>
                ) : null}
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  <strong>{selectedCustomer?.display_name ?? 'Selected customer'}</strong> ·{' '}
                  {selectedEligibility.replaceAll('_', ' ')}
                </span>
                <Button variant="secondary" onClick={() => setExistingCustomerId(null)}>
                  Change
                </Button>
              </div>
            )}
            {isRestricted ? (
              mayApproveRestricted ? (
                <Field
                  label="Manager approval reason"
                  required
                  hint="This reason is recorded with the rental commitment."
                >
                  <Input
                    maxLength={1000}
                    value={restrictedApprovalReason}
                    onChange={(event) => setRestrictedApprovalReason(event.target.value)}
                  />
                </Field>
              ) : (
                <Alert tone="caution">
                  A manager or higher must approve a new rental commitment for this Restricted
                  customer.
                </Alert>
              )
            ) : null}
            {existingCustomerId !== null && selectedEligibility === 'flagged' ? (
              <Alert tone="caution">
                This customer is Flagged. Review the warning; no additional approval is required by
                this state.
              </Alert>
            ) : null}
            {isDoNotRent ? (
              <Alert tone="critical">
                This customer is marked Do not rent. An owner or agency admin must reinstate the
                customer before a new rental commitment.
              </Alert>
            ) : null}
            {existingCustomerId === null && hasIdentityMatches ? (
              <div className="mt-3">
                <Alert tone="caution">
                  Potential matches were found for the request contact. Select the correct existing
                  customer, or record why this is a different person.
                </Alert>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                  {identityMatches.data?.map((match) => (
                    <li key={match.customer_id}>
                      {match.display_name} · {match.match_reason}
                    </li>
                  ))}
                </ul>
                <Field
                  label="Different-person reason"
                  required
                  hint="This decision is saved with the new customer record."
                >
                  <Input
                    maxLength={500}
                    value={differentPersonReason}
                    onChange={(event) => setDifferentPersonReason(event.target.value)}
                  />
                </Field>
              </div>
            ) : null}
            {existingCustomerId === null && identityMatches.isError ? (
              <Alert tone="critical">
                Identity matches could not be checked. Retry the check before creating a customer.
              </Alert>
            ) : null}
          </section>

          {existingCustomerId === null && !hasVerifiedNewCustomerPhone ? (
            <Alert tone="caution">
              This older request has no validated international telephone. Select an existing
              customer to continue; a new customer cannot be created from this request until a
              validated phone update is available.
            </Alert>
          ) : null}

          <TaxSelectionControl
            selectedTaxIds={taxIds}
            onChange={setTaxIds}
            label="Base rental taxes"
            hint="For agencies with multiple active taxes, choose the tax identities that apply to this booking request."
          />

          {lead.note === null ? null : (
            <div className="border-line bg-surface-muted rounded-md border px-4 py-3">
              <p className="text-ink-muted text-[0.75rem]">What they wrote</p>
              <p className="text-sm">{lead.note}</p>
            </div>
          )}

          <p className="text-ink-subtle text-[0.75rem]">
            {existingCustomerId === null
              ? 'This creates a customer'
              : 'This reuses the selected customer'}{' '}
            and a reserved rental, and marks the request converted. The car is held from that
            moment.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  )
}
