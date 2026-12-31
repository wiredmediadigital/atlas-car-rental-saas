import { Button, Card, CardBody, CardHeader } from '@/components/ui'

/**
 * Invoices and receipts, which Pevvy does not hold.
 *
 * Separating this from the activity timeline matters because they answer
 * different questions and only one of them leaves this product. "What was I
 * charged in March, and where is the PDF" is the payment provider's record;
 * "when did this subscription change, and who changed it" is ours. They used
 * to share a card, with the documents reduced to a sentence under a heading
 * about something else.
 *
 * NOTHING IS MIRRORED HERE. Pevvy stores no invoice, no receipt and no card
 * detail; the portal is the provider's own, opened through a short-lived URL
 * the server mints for the signed-in owner.
 *
 * THE LABEL IS NOT "MANAGE BILLING", although it opens the same portal as the
 * button at the top of the page. Two controls with one accessible name on one
 * page is a list of two identical entries to anybody reading it with a screen
 * reader, and a page-level test caught exactly that. The destination is shared;
 * the names are not.
 */

export interface BillingDocumentsCardProps {
  isPending: boolean
  onOpen: () => void
}

export function BillingDocumentsCard({ isPending, onOpen }: BillingDocumentsCardProps) {
  return (
    <Card>
      <CardHeader
        title="Invoices and receipts"
        description="Your payment provider holds your billing documents and your payment method."
      />
      <CardBody className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button variant="secondary" isLoading={isPending} onClick={onOpen}>
          Open billing portal
        </Button>
        <p className="text-ink-muted text-[0.8125rem] leading-5">
          Download invoices and receipts, update your card and change your billing address.
        </p>
      </CardBody>
    </Card>
  )
}
