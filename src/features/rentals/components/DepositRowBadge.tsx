import { Badge } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'
import type { RentalDepositBoardEntry } from '@/types/database'

import { depositRowBadge } from '../deposit-board'

export interface DepositRowBadgeProps {
  rental: RentalDepositBoardEntry
  locale: string
}

/**
 * A rental's deposit, in one badge or none.
 *
 * Owner acceptance scenario 9 could see a deposit only by opening the rental.
 * This puts the answer on the board without turning the board into a ledger:
 * at most one badge per row, naming whichever fact needs attention first.
 *
 * Silent when the deposit is finished or was never required, which is most
 * rows most of the time — a badge on every row is the same as no badge at all.
 */
export function DepositRowBadge({ rental, locale }: DepositRowBadgeProps) {
  const badge = depositRowBadge(rental)
  if (!badge) return null

  return (
    <Badge tone={badge.tone}>
      {formatMoney(badge.amountMinor, rental.currency, { locale })} {badge.label}
    </Badge>
  )
}
