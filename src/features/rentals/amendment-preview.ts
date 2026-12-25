import { z } from 'zod'
import { AppError } from '@/lib/supabase/errors'
import {
  PROTECTION_DECISIONS,
  resolveProtectionDecision,
  type ProtectionDecision,
} from './protection-decision'

/*
 * Both amendment previews describe the protection decision the same way, and
 * both have to tolerate a server that still sends only the old boolean.
 *
 * `protection_accepted` was the whole answer until the decision became a
 * recorded fact. It is kept, optional, so a preview from a database that has
 * not yet been migrated still parses -- but it is never read as a decline. See
 * `resolveProtectionDecision`: a false boolean means "no protection line
 * exists", which is not the same statement as "the customer said no".
 */
const protectionFacts = {
  protection_accepted: z.boolean().optional(),
  protection_decision: z.enum(PROTECTION_DECISIONS).optional(),
}

const minor = z.int()
const label = z.string().min(1)
const currency = z.string().regex(/^[A-Z]{3}$/)
const timestamp = label.refine((value) => Number.isFinite(Date.parse(value)))
const component = z.object({
  display_name: label,
  taxable_base_minor: minor,
  tax_minor: minor,
})
const product = z.object({
  line_id: label,
  description: label,
  amount_minor: minor,
  pricing_basis: z.enum(['per_day', 'per_rental', 'per_unit']),
  unit_price_minor: minor,
  quantity: z.int().positive(),
  billable_days: z.int().positive(),
  /*
   * Which kind of product this line is, where the server says so.
   *
   * Optional because `rental_extension_preview` does not select it yet: it
   * joins `rental_line_item_optional_products`, which has the column, but its
   * `additional_products` payload leaves it out. Until that one field is added,
   * an extension cannot name its protection line, and this schema would rather
   * admit that than let the dialog guess from a description. The moment the
   * server sends it, the line is labelled without another change here.
   */
  lifecycle_class: z.enum(['standard', 'full_duration_protection']).optional(),
})

// Both RPCs use a scalar jsonb_agg over the line's frozen snapshots. SQL NULL
// means no rows. A missing field, bad collection or bad component is not NULL.
const productTaxes = z
  .array(component)
  .nullable()
  .transform((rows) => rows ?? [])
const taxFacts = z
  .object({
    total_tax_minor: minor,
    allocation_available: z.boolean(),
    legacy: component.nullable(),
    components: z.array(component.extend({ tax_version_id: label })),
  })
  .refine(
    (facts) =>
      facts.components.reduce((sum, tax) => sum + tax.tax_minor, facts.legacy?.tax_minor ?? 0) ===
      facts.total_tax_minor,
  )
const settlement = z.object({
  rental_charges_minor: minor,
  customer_credit_minor: minor,
  adjusted_obligation_minor: minor,
  payments_minor: minor,
  outstanding_minor: minor,
  available_customer_credit_minor: minor,
})

const handover = z.object({
  quote_id: label,
  scheduled_start: timestamp,
  scheduled_end: timestamp,
  actual_handover_at: timestamp,
  original_billable_days: z.int().positive(),
  revised_billable_days: z.int().positive(),
  original_total_minor: minor,
  revised_total_minor: minor,
  financial_change_minor: minor,
  base_daily_rate_minor: minor.nullable(),
  original_base_hire_minor: minor,
  revised_base_hire_minor: minor,
  original_subtotal_minor: minor,
  revised_subtotal_minor: minor,
  original_tax_minor: minor,
  revised_tax_minor: minor,
  currency,
  original_tax_facts: taxFacts,
  revised_tax_facts: taxFacts,
  original_optional_products: z.array(product.extend({ product_id: label })),
  original_settlement: settlement,
  revised_settlement: settlement,
  deposit_position: z.object({ held_minor: minor }).nullable(),
  credit_note_tax_facts: z.array(
    z.object({
      document_number: label,
      gross_minor: minor,
      tax_minor: minor.nullable(),
      tax_attribution: label.nullable(),
      allocations: z.array(
        z.object({
          description: z.string().optional(),
          components: z
            .array(z.object({ display_name: label.optional(), tax_minor: minor }))
            .nullish(),
        }),
      ),
    }),
  ),
  current_invoice: z
    .object({ invoice_id: label, document_number: label, status: label })
    .nullable(),
  invoice_guidance: label.nullable(),
  ...protectionFacts,
  optional_products: z.array(product.extend({ product_id: label, taxes: productTaxes })),
})
const extension = z.object({
  quote_id: label,
  current_starts_at: timestamp,
  current_ends_at: timestamp,
  proposed_ends_at: timestamp,
  additional_billable_days: z.int().nonnegative(),
  current_total_minor: minor,
  revised_total_minor: minor,
  additional_hire_minor: minor,
  additional_gross_minor: minor,
  additional_products: z.array(product.extend({ taxes: productTaxes })),
  currency,
  ...protectionFacts,
  additional_tax_facts: z.object({
    total_tax_minor: minor,
    // The extension RPC emits rate_ppm via PostgreSQL's ->> text operator.
    components: z.array(
      component.extend({
        rate_ppm: z.union([z.int(), z.string().regex(/^\d+$/).transform(Number)]),
      }),
    ),
  }),
})

/**
 * A parsed preview always carries a decision, whatever the server sent.
 *
 * The wire shape keeps both fields optional because an un-migrated database
 * sends only the boolean. Everything downstream reads `protection_decision`
 * and never has to decide for itself what a missing field meant -- that choice
 * is made once, in `resolveProtectionDecision`, and it is the choice that stops
 * "we were not told" being printed as "the customer said no".
 */
export type EarlyHandoverPreview = z.infer<typeof handover> & {
  protection_decision: ProtectionDecision
}
export type RentalExtensionPreview = z.infer<typeof extension> & {
  protection_decision: ProtectionDecision
}
export type EarlyHandoverTaxFacts = z.infer<typeof taxFacts>
export type EarlyHandoverSettlement = z.infer<typeof settlement>

function invalidPreview(): never {
  throw new AppError(
    'validation',
    'The price or tax details are incomplete or inconsistent. Refresh the preview before confirming.',
  )
}

export function parseEarlyHandoverPreview(
  value: unknown,
  acceptedRate: number | null,
): EarlyHandoverPreview {
  const parsed = handover.safeParse(value)
  if (!parsed.success) invalidPreview()
  const q = parsed.data
  if (
    q.base_daily_rate_minor !== acceptedRate ||
    q.original_tax_facts.total_tax_minor !== q.original_tax_minor ||
    q.revised_tax_facts.total_tax_minor !== q.revised_tax_minor ||
    q.original_settlement.rental_charges_minor !== q.original_total_minor ||
    q.revised_settlement.rental_charges_minor !== q.revised_total_minor ||
    q.revised_total_minor - q.original_total_minor !== q.financial_change_minor
  )
    invalidPreview()
  return { ...q, protection_decision: resolveProtectionDecision(q) }
}

export function parseRentalExtensionPreview(value: unknown): RentalExtensionPreview {
  const parsed = extension.safeParse(value)
  if (
    !parsed.success ||
    parsed.data.current_total_minor + parsed.data.additional_gross_minor !==
      parsed.data.revised_total_minor
  )
    invalidPreview()
  return { ...parsed.data, protection_decision: resolveProtectionDecision(parsed.data) }
}
