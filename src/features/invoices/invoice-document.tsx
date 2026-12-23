import { Document, Font, Page, StyleSheet, Text, View } from '@react-pdf/renderer'

import { formatDate, formatDateTime, type DateDisplayOptions } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'

import { dailyHireDisclosure } from '../rentals/hire-disclosure'
import { describeChargeLine } from '../rentals/charge-description'
import { CHARGE_KIND_LABELS, formatTaxRate } from '../rentals/pricing'
import { formatTaxRatePpm } from '../taxes/precision'
import {
  uniqueDocumentTaxRegistrations,
  wrapLongPdfWord,
  type DocumentTaxRegistration,
} from '../taxes/document-registrations'
import {
  chargeLines,
  formatAddress,
  isReversal,
  type TaxComponentSnapshot,
  type TaxDocumentSnapshot,
  type CreditNoteSnapshot,
  type InvoiceSnapshot,
} from './snapshot'

/**
 * The rental invoice, as a real PDF.
 *
 * Rendered by @react-pdf/renderer into actual bytes — the same component in
 * the browser (`pdf().toBlob()`) and in Node (`renderToBuffer`), which is what
 * makes "the invoice works" a checkable claim rather than something somebody
 * saw once on a screen. It is the discipline `ContractDocument` already keeps,
 * and the two documents are deliberately siblings.
 *
 * EVERYTHING IT DRAWS COMES FROM THE SNAPSHOT.
 *
 * Not the rental, not the customer record, not the fleet. An invoice assembled
 * from live rows is rewritten whenever anything it mentions changes, and the
 * copy in the customer's inbox stops matching the copy in the system. The
 * totals are read from the snapshot rather than re-added here for the same
 * reason: a document that recomputes its own value has a second opinion about
 * it, and the customer is holding the first one.
 *
 * No custom fonts: Helvetica is embedded by the PDF standard, so an invoice
 * opened seven years from now by an auditor renders without a network fetch.
 */

/**
 * Words are never broken across lines. The default splits on hyphens, which
 * turns a registration plate or an invoice number into two halves — and those
 * are exactly the fields somebody reconciles a payment against.
 */
Font.registerHyphenationCallback((word) => [word])

const ink = '#101614'
const muted = '#5c6b66'
const rule = '#d5ded9'
const wash = '#f2f6f4'
const credit = '#8a3324'

const styles = StyleSheet.create({
  page: {
    paddingTop: 44,
    paddingBottom: 56,
    paddingHorizontal: 44,
    fontSize: 9,
    fontFamily: 'Helvetica',
    color: ink,
    lineHeight: 1.45,
  },

  masthead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    borderBottomWidth: 1.5,
    borderBottomColor: ink,
    paddingBottom: 10,
    marginBottom: 16,
  },
  agencyIdentity: { flex: 1, minWidth: 0, paddingRight: 18 },
  documentIdentity: { width: 176, flexShrink: 0, alignItems: 'flex-end' },
  agencyName: {
    fontSize: 15,
    lineHeight: 1.2,
    marginBottom: 6,
    fontFamily: 'Helvetica-Bold',
    letterSpacing: -0.3,
  },
  agencyLine: { fontSize: 8, lineHeight: 1.35, color: muted },
  agencyTaxRegistration: { fontSize: 7.5, lineHeight: 1.3, color: muted },
  documentTitle: {
    fontSize: 8,
    fontFamily: 'Helvetica-Bold',
    letterSpacing: 1.4,
    textAlign: 'right',
  },
  documentNumber: { fontSize: 13, fontFamily: 'Helvetica-Bold', textAlign: 'right', marginTop: 3 },
  issuedLine: { fontSize: 7.5, color: muted, textAlign: 'right', marginTop: 1 },

  voidStamp: {
    marginTop: 4,
    fontSize: 9,
    fontFamily: 'Helvetica-Bold',
    letterSpacing: 2,
    color: credit,
    textAlign: 'right',
  },

  sectionHeading: {
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    letterSpacing: 1.2,
    color: muted,
    marginTop: 14,
    marginBottom: 6,
  },

  columns: { flexDirection: 'row', gap: 18 },
  column: { flex: 1 },
  panel: { backgroundColor: wash, borderRadius: 3, padding: 10 },

  row: { flexDirection: 'row', marginBottom: 2 },
  rowLabel: { width: 92, color: muted, fontSize: 8 },
  rowValue: { flex: 1, fontSize: 8.5 },

  tableHead: {
    flexDirection: 'row',
    borderBottomWidth: 0.75,
    borderBottomColor: ink,
    paddingBottom: 3,
    marginBottom: 3,
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: 0.5,
    borderBottomColor: rule,
    paddingVertical: 3.5,
  },
  cellDescription: { flex: 1, fontSize: 8.5 },
  cellKind: { width: 84, fontSize: 8, color: muted },
  cellQuantity: { width: 34, fontSize: 8.5, textAlign: 'right' },
  cellAmount: { width: 72, fontSize: 8.5, textAlign: 'right' },
  headCell: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', letterSpacing: 0.6, color: muted },
  reversalNote: { fontSize: 7.5, color: credit, marginTop: 1 },

  totals: { marginTop: 8, alignItems: 'flex-end' },
  totalRow: {
    flexDirection: 'row',
    width: 230,
    justifyContent: 'space-between',
    paddingVertical: 1.5,
  },
  totalLabel: { fontSize: 8.5, color: muted },
  totalValue: { fontSize: 8.5 },
  grandRow: {
    flexDirection: 'row',
    width: 230,
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: ink,
    marginTop: 4,
    paddingTop: 4,
  },
  grandLabel: { fontSize: 9.5, fontFamily: 'Helvetica-Bold' },
  grandValue: { fontSize: 9.5, fontFamily: 'Helvetica-Bold' },

  note: { fontSize: 7.5, color: muted, marginTop: 10 },
  taxNote: { fontSize: 7.5, color: muted, marginTop: 2, width: 230, textAlign: 'right' },
  footer: {
    position: 'absolute',
    bottom: 28,
    left: 44,
    right: 44,
    borderTopWidth: 0.5,
    borderTopColor: rule,
    paddingTop: 6,
    fontSize: 7,
    color: muted,
  },
})

/**
 * A block of label/value rows, with the blank ones dropped.
 *
 * Filtering happens here rather than in a component that returns `null` for
 * an empty value: @react-pdf renders a tree of its own primitives and a
 * component that renders nothing crashes it. An agency that left its website
 * blank should get a document with no website line, not no document.
 */
function Rows({ entries }: { entries: ReadonlyArray<readonly [string, string]> }) {
  return (
    <>
      {entries
        .filter(([, value]) => value.trim() !== '')
        .map(([label, value]) => (
          <View key={label} style={styles.row}>
            <Text style={styles.rowLabel}>{label}</Text>
            <Text style={styles.rowValue}>{value}</Text>
          </View>
        ))}
    </>
  )
}

function kindLabel(kind: string): string {
  const labels = CHARGE_KIND_LABELS as Readonly<Record<string, string>>
  return labels[kind] ?? kind.replace(/_/g, ' ')
}

function documentTaxRows(document: TaxDocumentSnapshot | null | undefined): TaxComponentSnapshot[] {
  if (!document) return []
  return [
    ...(document.legacy ? [document.legacy] : []),
    ...(Array.isArray(document.components) ? document.components : []),
  ]
}

function taxRowLabel(component: TaxComponentSnapshot): string {
  const name = component.display_name?.trim() || 'Tax'
  const rate =
    typeof component.rate_ppm === 'number' ? ` (${formatTaxRatePpm(component.rate_ppm)})` : ''
  return `${name}${rate}`
}

/**
 * A date in the agency's own zone, or nothing at all.
 *
 * The zone comes from the snapshot rather than the browser: a document issued
 * in Lagos should not read differently because it was opened in Vancouver.
 */
function dateOrBlank(value: string | null | undefined, zone: DateDisplayOptions): string {
  if (typeof value !== 'string' || value === '') return ''
  return formatDate(new Date(value), zone)
}

interface DocumentMastheadProps {
  agency: NonNullable<InvoiceSnapshot['agency']>
  title: 'INVOICE' | 'CREDIT NOTE'
  documentNumber: string
  issuedAt: string | null
  zone: DateDisplayOptions
  isVoid?: boolean
  statusLabel?: string
  taxRegistrations?: readonly DocumentTaxRegistration[]
}

function DocumentMasthead({
  agency,
  title,
  documentNumber,
  issuedAt,
  zone,
  isVoid = false,
  statusLabel,
  taxRegistrations = [],
}: DocumentMastheadProps) {
  const address = formatAddress(agency.address)

  return (
    <View style={styles.masthead}>
      <View style={styles.agencyIdentity}>
        <Text style={styles.agencyName}>{agency.name ?? ''}</Text>
        {agency.legal_name ? <Text style={styles.agencyLine}>{agency.legal_name}</Text> : null}
        {address ? <Text style={styles.agencyLine}>{address}</Text> : null}
        {agency.tax_identifier ? (
          <Text style={styles.agencyLine}>Tax ID {agency.tax_identifier}</Text>
        ) : null}
        {agency.email ? <Text style={styles.agencyLine}>{agency.email}</Text> : null}
        {taxRegistrations.map((registration) => (
          <Text
            key={`${registration.taxName}-${registration.registrationNumber}`}
            style={styles.agencyTaxRegistration}
            hyphenationCallback={wrapLongPdfWord}
          >
            {registration.taxName} Registration No.: {registration.registrationNumber}
          </Text>
        ))}
      </View>
      <View style={styles.documentIdentity}>
        <Text style={styles.documentTitle}>{title}</Text>
        <Text style={styles.documentNumber}>{documentNumber}</Text>
        {issuedAt ? (
          <Text style={styles.issuedLine}>Issued {formatDateTime(new Date(issuedAt), zone)}</Text>
        ) : null}
        {statusLabel ? <Text style={styles.issuedLine}>Status {statusLabel}</Text> : null}
        {isVoid ? <Text style={styles.voidStamp}>VOID</Text> : null}
      </View>
    </View>
  )
}

export interface InvoiceDocumentProps {
  snapshot: InvoiceSnapshot
  documentNumber: string
  issuedAt: string | null
  /** Stamped across the header, because a voided invoice still gets printed. */
  isVoid?: boolean
  /** Current lifecycle/settlement status, refreshed when the PDF is opened. */
  statusLabel?: string
  /** What has already been credited against this invoice, in minor units. */
  creditedMinor?: number
  /** What has been paid towards it. Deposits are excluded upstream. */
  paidMinor?: number
  /** Only affects how dates and numbers read; never what they are. */
  locale?: string
}

export function InvoiceDocument({
  snapshot,
  documentNumber,
  issuedAt,
  isVoid = false,
  statusLabel,
  creditedMinor = 0,
  paidMinor = 0,
  locale = 'en',
}: InvoiceDocumentProps) {
  const agency = snapshot.agency ?? {}
  const customer = snapshot.customer ?? {}
  const vehicle = snapshot.vehicle ?? {}
  const rental = snapshot.rental ?? {}
  const totals = snapshot.totals ?? {}
  const deposit = snapshot.deposit ?? {}
  const currency = (totals.currency ?? 'USD').toUpperCase()
  const lines = chargeLines(snapshot)
  const zone: DateDisplayOptions = { locale, timeZone: agency.time_zone || 'UTC' }

  const money = (amountMinor: number | null | undefined) =>
    formatMoney(typeof amountMinor === 'number' ? amountMinor : 0, currency)

  const total = totals.total_minor ?? 0
  const customerCreditApplied = snapshot.customer_credit_applied_minor ?? 0
  const outstanding = Math.max(total - customerCreditApplied - creditedMinor - paidMinor, 0)
  const subtotal = (totals.subtotal_minor ?? 0) + (totals.extras_minor ?? 0)
  const untaxedCharges = lines.reduce((sum, line) => {
    const hasRecordedTaxComponents = (line.tax_components?.length ?? 0) > 0
    const isUntaxed =
      !hasRecordedTaxComponents && (line.tax_treatment === 'untaxed' || line.is_taxable === false)
    return isUntaxed ? sum + line.amount_minor : sum
  }, 0)
  const taxDocument = snapshot.tax_document
  const taxRows = documentTaxRows(taxDocument)
  const hasDetailedTaxRows = taxRows.length > 0

  const vehicleLine = [vehicle.make, vehicle.model, vehicle.model_year]
    .filter((part) => part !== null && part !== undefined && part !== '')
    .join(' ')

  return (
    <Document
      title={`Invoice ${documentNumber}`}
      author={agency.legal_name ?? agency.name ?? undefined}
    >
      <Page size="A4" style={styles.page}>
        <DocumentMasthead
          agency={agency}
          title="INVOICE"
          documentNumber={documentNumber}
          issuedAt={issuedAt}
          zone={zone}
          isVoid={isVoid}
          statusLabel={statusLabel}
          taxRegistrations={uniqueDocumentTaxRegistrations(taxRows)}
        />

        <View style={styles.columns}>
          <View style={styles.column}>
            <Text style={styles.sectionHeading}>BILLED TO</Text>
            <View style={styles.panel}>
              <Text style={{ fontFamily: 'Helvetica-Bold', fontSize: 9.5 }}>
                {customer.display_name ?? ''}
              </Text>
              {formatAddress(customer.address) ? (
                <Text style={styles.agencyLine}>{formatAddress(customer.address)}</Text>
              ) : null}
              {customer.email ? <Text style={styles.agencyLine}>{customer.email}</Text> : null}
              {customer.phone ? <Text style={styles.agencyLine}>{customer.phone}</Text> : null}
            </View>
          </View>

          <View style={styles.column}>
            <Text style={styles.sectionHeading}>RENTAL</Text>
            <View style={styles.panel}>
              <Rows
                entries={[
                  ['Reference', rental.reference ?? ''],
                  ['Vehicle', vehicleLine],
                  ['Plate', vehicle.registration_plate ?? ''],
                  ['From', dateOrBlank(rental.starts_at, zone)],
                  ['To', dateOrBlank(rental.ends_at, zone)],
                  [
                    'Billable days',
                    typeof rental.billable_days === 'number' ? String(rental.billable_days) : '',
                  ],
                ]}
              />
            </View>
          </View>
        </View>

        <Text style={styles.sectionHeading}>CHARGES</Text>
        <View style={styles.tableHead}>
          <Text style={[styles.cellKind, styles.headCell]}>KIND</Text>
          <Text style={[styles.cellDescription, styles.headCell]}>DESCRIPTION</Text>
          <Text style={[styles.cellQuantity, styles.headCell]}>QTY</Text>
          <Text style={[styles.cellAmount, styles.headCell]}>AMOUNT</Text>
        </View>

        {lines.map((line, index) => (
          <View key={index} style={styles.tableRow}>
            <Text style={styles.cellKind}>{kindLabel(line.kind)}</Text>
            <View style={styles.cellDescription}>
              <Text>
                {dailyHireDisclosure(
                  snapshot.presentation,
                  currency,
                  line,
                  rental,
                  rental.pricing_model,
                ) ??
                  describeChargeLine(line, currency) ??
                  kindLabel(line.kind)}
              </Text>
              {/*
                A reversal is shown as a reversal rather than netted away. A
                document that silently drops a corrected charge hides the
                correction from the person most entitled to see it.
              */}
              {isReversal(line) ? (
                <Text style={styles.reversalNote}>
                  Reverses an earlier charge
                  {line.reversal_reason ? ` — ${line.reversal_reason}` : ''}
                </Text>
              ) : null}
            </View>
            <Text style={styles.cellQuantity}>
              {line.quantity === null || line.quantity === undefined ? '' : String(line.quantity)}
            </Text>
            <Text style={styles.cellAmount}>{money(line.amount_minor)}</Text>
          </View>
        ))}

        <View style={styles.totals}>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Subtotal</Text>
            <Text style={styles.totalValue}>{money(subtotal)}</Text>
          </View>
          {untaxedCharges !== 0 ? (
            <Text style={styles.taxNote}>Includes untaxed charges of {money(untaxedCharges)}.</Text>
          ) : null}
          {totals.discount_minor ? (
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Discount</Text>
              <Text style={styles.totalValue}>{money(-Math.abs(totals.discount_minor))}</Text>
            </View>
          ) : null}
          {hasDetailedTaxRows ? (
            taxRows.map((component, index) => (
              <View
                style={styles.totalRow}
                key={`${component.tax_version_id ?? component.tax_code ?? 'tax'}-${index}`}
              >
                <Text style={styles.totalLabel}>{taxRowLabel(component)}</Text>
                <Text style={styles.totalValue}>{money(component.tax_minor)}</Text>
              </View>
            ))
          ) : (
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>
                {totals.tax_label ?? 'Tax'}
                {typeof totals.tax_rate_bps === 'number' && totals.tax_rate_bps > 0
                  ? ` (${formatTaxRate(totals.tax_rate_bps)})`
                  : ''}
              </Text>
              <Text style={styles.totalValue}>{money(totals.tax_minor)}</Text>
            </View>
          )}
          {taxDocument?.tax_treatment === 'legacy_unallocated' ||
          taxDocument?.tax_treatment === 'mixed' ? (
            <Text style={styles.taxNote}>
              Original tax was recorded as a total; tax by charge was not documented.
            </Text>
          ) : null}

          <View style={styles.grandRow}>
            <Text style={styles.grandLabel}>Total</Text>
            <Text style={styles.grandValue}>{money(total)}</Text>
          </View>

          {customerCreditApplied > 0 ? (
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Customer credit applied</Text>
              <Text style={styles.totalValue}>{money(-customerCreditApplied)}</Text>
            </View>
          ) : null}

          {creditedMinor > 0 ? (
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Credited</Text>
              <Text style={styles.totalValue}>{money(-creditedMinor)}</Text>
            </View>
          ) : null}
          {paidMinor !== 0 ? (
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Paid</Text>
              <Text style={styles.totalValue}>{money(-paidMinor)}</Text>
            </View>
          ) : null}
          <View style={styles.grandRow}>
            <Text style={styles.grandLabel}>{isVoid ? 'Not payable' : 'Amount due'}</Text>
            <Text style={styles.grandValue}>{isVoid ? '—' : money(outstanding)}</Text>
          </View>
        </View>

        {/*
          A deposit is stated and never counted. It is the agency's to return,
          so folding it into "paid" would tell the customer they owed less than
          they do and tell the agency it had earned money it has not.
        */}
        {deposit.agreed_minor ? (
          <Text style={styles.note}>
            A refundable deposit of {money(deposit.agreed_minor)} is held separately and is not
            applied to this invoice.
          </Text>
        ) : null}

        <Text style={styles.footer} fixed>
          {agency.footer ?? `${agency.name ?? ''} · ${documentNumber}`}
        </Text>
      </Page>
    </Document>
  )
}

export interface CreditNoteDocumentProps {
  snapshot: CreditNoteSnapshot
  documentNumber: string
  issuedAt: string | null
  locale?: string
}

/**
 * A credit note: short, and explicit about what it corrects.
 *
 * It restates no charges. Its whole job is to say which invoice is being
 * reduced, by how much, and why — and to carry its own number, so the invoice
 * sequence keeps no gap.
 */
export function CreditNoteDocument({
  snapshot,
  documentNumber,
  issuedAt,
  locale = 'en',
}: CreditNoteDocumentProps) {
  const invoice = snapshot.invoice_snapshot ?? {}
  const agency = invoice.agency ?? {}
  const customer = invoice.customer ?? {}
  const currency = (invoice.totals?.currency ?? 'USD').toUpperCase()
  const amount = snapshot.amount_minor ?? 0
  const zone: DateDisplayOptions = { locale, timeZone: agency.time_zone || 'UTC' }
  const creditTax = snapshot.credit_tax_document
  const creditedTaxRows = documentTaxRows(creditTax?.tax_document)
  const creditRegistrationComponents = creditTax?.allocations?.length
    ? creditTax.allocations.flatMap((line) => line.components)
    : creditedTaxRows.length
      ? creditedTaxRows
      : creditTax?.tax_attribution === 'full_document_snapshot'
        ? documentTaxRows(invoice.tax_document)
        : []

  return (
    <Document title={`Credit note ${documentNumber}`} author={agency.name ?? undefined}>
      <Page size="A4" style={styles.page}>
        <DocumentMasthead
          agency={agency}
          title="CREDIT NOTE"
          documentNumber={documentNumber}
          issuedAt={issuedAt}
          zone={zone}
          taxRegistrations={uniqueDocumentTaxRegistrations(creditRegistrationComponents)}
        />

        <Text style={styles.sectionHeading}>ISSUED TO</Text>
        <View style={styles.panel}>
          <Text style={{ fontFamily: 'Helvetica-Bold', fontSize: 9.5 }}>
            {customer.display_name ?? ''}
          </Text>
          {formatAddress(customer.address) ? (
            <Text style={styles.agencyLine}>{formatAddress(customer.address)}</Text>
          ) : null}
        </View>

        <Text style={styles.sectionHeading}>CORRECTION</Text>
        <View style={styles.panel}>
          <Rows
            entries={[
              ['Rental', invoice.rental?.reference ?? ''],
              ['Credits invoice', snapshot.credits?.document_number ?? ''],
              ['Invoice issued', dateOrBlank(snapshot.credits?.issued_at, zone)],
              ['Invoice total', formatMoney(snapshot.credits?.total_minor ?? 0, currency)],
              ['Reason', snapshot.reason ?? ''],
            ]}
          />
        </View>

        <View style={styles.totals}>
          <View style={styles.grandRow}>
            <Text style={styles.grandLabel}>Credited</Text>
            <Text style={styles.grandValue}>{formatMoney(amount, currency)}</Text>
          </View>
        </View>

        {creditTax?.allocations?.length ? (
          <>
            <Text style={styles.sectionHeading}>CREDITED CHARGES</Text>
            {creditTax.allocations.map((line) => (
              <View key={line.line_item_id} wrap={false} style={styles.panel}>
                <Text>
                  {line.description} · Net {formatMoney(line.net_minor, currency)}
                </Text>
                {line.components.map((c, i) => (
                  <Text key={i}>
                    {taxRowLabel(c)} · Base {formatMoney(c.taxable_base_minor ?? 0, currency)} · Tax{' '}
                    {formatMoney(c.tax_minor ?? 0, currency)}
                  </Text>
                ))}
              </View>
            ))}
            <Text>
              Net credit {formatMoney(creditTax.net_minor ?? 0, currency)} · Total tax{' '}
              {formatMoney(creditTax.tax_minor ?? 0, currency)}
            </Text>
          </>
        ) : creditTax?.tax_attribution === 'full_document_snapshot' &&
          creditedTaxRows.length > 0 ? (
          <>
            <Text style={styles.sectionHeading}>TAX FACTS REVERSED</Text>
            {creditTax.net_minor != null && creditTax.tax_minor != null ? (
              <Text>
                Net credit {formatMoney(creditTax.net_minor, currency)} · Total tax{' '}
                {formatMoney(creditTax.tax_minor, currency)}
              </Text>
            ) : null}
            <View style={styles.panel}>
              {creditedTaxRows.map((component, index) => (
                <View
                  style={styles.row}
                  key={`${component.tax_version_id ?? component.tax_code ?? 'tax'}-${index}`}
                >
                  <Text style={styles.rowLabel}>
                    {taxRowLabel(component)}
                    {component.taxable_base_minor != null
                      ? ' · Base ' + formatMoney(component.taxable_base_minor, currency)
                      : ''}
                  </Text>
                  <Text style={styles.rowValue}>
                    {formatMoney(component.tax_minor ?? 0, currency)}
                  </Text>
                </View>
              ))}
            </View>
          </>
        ) : creditTax?.tax_attribution === 'full_document_snapshot' &&
          creditTax.tax_minor != null ? (
          <Text>
            {creditTax.net_minor != null
              ? 'Net credit ' + formatMoney(creditTax.net_minor, currency) + ' · '
              : null}
            Original tax {formatMoney(creditTax.tax_minor, currency)}. The original invoice recorded
            tax only as a total, without a breakdown by charge.
          </Text>
        ) : (
          <Text style={styles.note}>
            The original tax breakdown was not recorded on this invoice. Current tax settings were
            not used.
          </Text>
        )}

        <Text style={styles.note}>
          This credit note reduces the invoice named above. That invoice is unchanged and remains
          part of the agency records.
        </Text>

        <Text style={styles.footer} fixed>
          {agency.footer ?? `${agency.name ?? ''} · ${documentNumber}`}
        </Text>
      </Page>
    </Document>
  )
}
