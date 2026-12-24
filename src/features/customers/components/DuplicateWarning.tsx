import { useEffect, useState } from 'react'
import { UserSearch } from 'lucide-react'
import { Link } from 'react-router-dom'

import { paths } from '@/app/routes/paths'
import { Alert, Badge } from '@/components/ui'

import { useDuplicateCheck } from '../queries'

const EMPTY_MATCHES: never[] = []

export interface DifferentPersonDecision {
  matchedCustomerId: string
  matchKind: 'email' | 'phone'
  reason: string
}

export interface DuplicateWarningProps {
  email?: string
  phone?: string
  documents?: readonly {
    document_type: string
    document_number: string
    issuing_country?: string | null
  }[]
  excludeCustomerId?: string | undefined
  /** Copy shown above the candidate list. */
  title?: string
  /**
   * Whether this screen can act on a match by declaring a different person.
   *
   * False while an EXISTING record is being edited, where the warning is
   * information and nothing else. A long-standing shared telephone number
   * still matches the neighbours it has always matched, and offering the
   * confirm-and-explain controls there asks somebody correcting an address to
   * re-make a decision the agency already made -- and makes the screen look as
   * though the save depends on it, which it does not.
   */
  canRecordSeparatePerson?: boolean
  onResolutionChange?: (
    decisions: DifferentPersonDecision[],
    hasStrongMatch: boolean,
    hasUnresolvedWeakMatch: boolean,
  ) => void
}

/**
 * Surfaces customers who may already be this person.
 *
 * It warns and links; it never merges, and it never blocks. Two people can share
 * a phone number and two people can be called the same thing — deciding they are
 * one person is a judgement a member of staff makes with the customer in front
 * of them, not something an algorithm should do silently to an agency's records.
 *
 * The one case that *is* refused happens in the database: a repeated passport or
 * licence number hits a unique index, because that is not a resemblance, it is
 * the same document.
 */
export function DuplicateWarning({
  email = '',
  phone = '',
  documents = [],
  excludeCustomerId,
  title = 'This might already be one of your customers',
  canRecordSeparatePerson = true,
  onResolutionChange,
}: DuplicateWarningProps) {
  const [resolutions, setResolutions] = useState<
    Record<string, { confirmed: boolean; reason: string }>
  >({})
  const hasContact = email.trim().length > 3 || phone.replace(/[^0-9]/g, '').length >= 6
  const hasDocument = documents.some((entry) => entry.document_number.trim().length >= 2)

  const probe = {
    email: email.trim() || null,
    phone: phone.trim() || null,
    documents,
    excludeCustomerId: excludeCustomerId ?? null,
  }

  const { data, isFetching } = useDuplicateCheck(probe, hasContact || hasDocument)

  const matches = data ?? EMPTY_MATCHES
  const hasStrongMatch = matches.some((match) => match.match_strength === 'strong')

  useEffect(() => {
    const weakMatches = matches.filter((match) => match.match_strength !== 'strong')
    const decisions: DifferentPersonDecision[] = weakMatches.flatMap((match) => {
      const resolution = resolutions[match.customer_id]
      if (!resolution?.confirmed || resolution.reason.trim().length < 3) return []
      const reason = match.match_reason.toLowerCase()
      const matchKinds: DifferentPersonDecision['matchKind'][] = []
      if (reason.includes('email')) matchKinds.push('email')
      if (reason.includes('phone')) matchKinds.push('phone')
      return matchKinds.map((matchKind) => ({
        matchedCustomerId: match.customer_id,
        matchKind,
        reason: resolution.reason.trim(),
      }))
    })
    onResolutionChange?.(
      decisions,
      hasStrongMatch,
      isFetching ||
        weakMatches.some(
          (match) => !decisions.some((item) => item.matchedCustomerId === match.customer_id),
        ),
    )
  }, [hasStrongMatch, isFetching, matches, onResolutionChange, resolutions])

  if (matches.length === 0) return null

  return (
    <Alert tone={hasStrongMatch ? 'caution' : 'info'} title={title}>
      <p className="mb-2">
        {!canRecordSeparatePerson
          ? 'These customers share contact details with this record. Nothing has to be done about it here.'
          : hasStrongMatch
            ? 'A customer with the same identification already exists. Open it instead of creating a second record.'
            : 'These customers share contact details. If one is the same person, open that record. To create a separate record, confirm the difference and record a short reason.'}
      </p>

      <ul className="space-y-1.5">
        {matches.map((match) => (
          <li key={match.customer_id} className="flex flex-wrap items-center gap-2">
            <UserSearch className="size-3.5 shrink-0" aria-hidden="true" />
            <Link
              to={`${paths.customers}/${match.customer_id}`}
              className="font-medium underline underline-offset-2"
            >
              {match.display_name}
            </Link>
            <span className="text-[0.75rem]">{match.match_reason}</span>
            {match.archived_at ? <Badge tone="neutral">Archived</Badge> : null}
            {canRecordSeparatePerson && match.match_strength !== 'strong' ? (
              <div className="basis-full pl-6">
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={resolutions[match.customer_id]?.confirmed ?? false}
                    onChange={(event) =>
                      setResolutions((current) => ({
                        ...current,
                        [match.customer_id]: {
                          confirmed: event.target.checked,
                          reason: current[match.customer_id]?.reason ?? '',
                        },
                      }))
                    }
                  />
                  I confirmed this is a different person
                </label>
                <input
                  className="border-line mt-1 w-full rounded-md border px-2.5 py-2 text-sm"
                  aria-label={`Reason ${match.display_name} is a different person`}
                  placeholder="Reason (for example, shared family phone)"
                  maxLength={500}
                  value={resolutions[match.customer_id]?.reason ?? ''}
                  onChange={(event) =>
                    setResolutions((current) => ({
                      ...current,
                      [match.customer_id]: {
                        confirmed: current[match.customer_id]?.confirmed ?? false,
                        reason: event.target.value,
                      },
                    }))
                  }
                />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </Alert>
  )
}
