import { useRentalMessages } from '../queries'

import { MessageLog } from './MessageLog'

/**
 * The messages one booking has produced.
 *
 * A thin wrapper so the list itself takes data rather than a query, and can
 * therefore be rendered in a test without a client. The two surfaces that use
 * it — a booking and a customer — differ only in which rows they fetch.
 */
export function RentalMessageLog({
  rentalId,
  locale,
  timeZone,
}: {
  readonly rentalId: string
  readonly locale: string
  readonly timeZone: string
}) {
  const messages = useRentalMessages(rentalId)

  return (
    <MessageLog
      messages={messages.data ?? []}
      isLoading={messages.isPending}
      locale={locale}
      timeZone={timeZone}
    />
  )
}
