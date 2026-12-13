# DR-C1 staging financial impact assessment SQL

Run this script manually in the SQL Editor for the approved staging Supabase project `yeklucfthspvejlkffln`. Do not run it against production.

The script uses a read-only transaction and returns aggregate counts and totals only. It does not return customer, rental, invoice, or credit-note identifiers.

## How to interpret the results

- Result 01 counts issued invoices and credit notes.
- Result 02 identifies prior-credit and unavailable-attribution cohorts. An unattributed note is one whose C1 `tax_attribution` value is absent or differs from `line_allocated`.
- Result 03 screens signed, negative, zero-net, discount-flagged, and unreconciled line snapshots. Cohorts can overlap. These counts identify records for review and do not decide whether every individual correction is permitted.
- Result 04 aggregates payment activity for rentals with an unattributed credit and remaining invoice balance.

The discount flag count may not capture all historical discount representations. Older snapshots may lack C1 fields. These are classifications from currently stored facts and do not guarantee every post-migration outcome. If a referenced column is missing, stop and provide the SQL error rather than changing the query against hosted schema without review.

```sql
BEGIN TRANSACTION READ ONLY;

-- 01. Issued documents
SELECT
  '01_document_population' AS result,
  count(*) FILTER (
    WHERE kind = 'invoice' AND status = 'issued'
  ) AS issued_invoices,
  count(*) FILTER (
    WHERE kind = 'credit_note' AND status = 'issued'
  ) AS issued_credit_notes
FROM public.rental_invoices;

-- 02. Credits and unavailable historical attribution
WITH invoices AS (
  SELECT id, total_minor
  FROM public.rental_invoices
  WHERE kind = 'invoice' AND status = 'issued'
),
credits AS (
  SELECT
    credits_invoice_id AS invoice_id,
    count(*) AS credit_count,
    sum(total_minor)::bigint AS credited_minor,
    bool_or(
      snapshot #>> '{credit_tax_document,tax_attribution}'
        IS DISTINCT FROM 'line_allocated'
    ) AS has_unattributed_credit
  FROM public.rental_invoices
  WHERE kind = 'credit_note'
    AND status = 'issued'
    AND credits_invoice_id IS NOT NULL
  GROUP BY credits_invoice_id
)
SELECT
  '02_credit_history' AS result,
  count(*) AS issued_invoices,
  count(*) FILTER (WHERE c.invoice_id IS NOT NULL) AS invoices_with_credits,
  count(*) FILTER (
    WHERE coalesce(c.credited_minor, 0) > 0
      AND c.credited_minor < i.total_minor
  ) AS invoices_with_partial_credit_balance,
  count(*) FILTER (
    WHERE coalesce(c.has_unattributed_credit, false)
  ) AS invoices_with_unattributed_prior_credit,
  count(*) FILTER (
    WHERE coalesce(c.has_unattributed_credit, false)
      AND coalesce(c.credited_minor, 0) < i.total_minor
  ) AS unattributed_credit_with_remaining_balance,
  count(*) FILTER (
    WHERE coalesce(c.has_unattributed_credit, false)
      AND coalesce(c.credited_minor, 0) >= i.total_minor
  ) AS fully_credited_with_unattributed_history,
  coalesce(sum(c.credited_minor), 0)::bigint AS issued_credit_minor,
  coalesce(sum(
    CASE WHEN coalesce(c.has_unattributed_credit, false)
      THEN greatest(i.total_minor - coalesce(c.credited_minor, 0), 0)
      ELSE 0
    END
  ), 0)::bigint AS remaining_minor_in_unattributed_cohort
FROM invoices i
LEFT JOIN credits c ON c.invoice_id = i.id;

-- 03. Signed, discount, zero-net and line attribution screening.
-- Categories may overlap. This identifies records for review and does not
-- decide whether a specific correction can be posted.
WITH invoices AS (
  SELECT id, total_minor, tax_minor, snapshot
  FROM public.rental_invoices
  WHERE kind = 'invoice' AND status = 'issued'
),
lines AS (
  SELECT
    i.id,
    i.total_minor,
    i.tax_minor,
    l.value AS line,
    CASE
      WHEN jsonb_typeof(l.value->'amount_minor') = 'number'
      THEN (l.value->>'amount_minor')::numeric
      ELSE NULL
    END AS amount_minor,
    coalesce(
      (l.value->>'tax_selection_recorded')::boolean,
      false
    ) AS selection_recorded,
    CASE
      WHEN jsonb_typeof(l.value->'tax_components') = 'array'
      THEN jsonb_array_length(l.value->'tax_components')
      ELSE 0
    END AS component_count
  FROM invoices i
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE
      WHEN jsonb_typeof(i.snapshot->'lines') = 'array'
      THEN i.snapshot->'lines'
      ELSE '[]'::jsonb
    END
  ) AS l(value)
),
line_summary AS (
  SELECT
    i.id,
    i.total_minor,
    i.tax_minor,
    count(l.line) AS line_count,
    bool_or(l.amount_minor < 0) AS has_negative_line,
    bool_or(l.amount_minor = 0) AS has_zero_net_line,
    bool_or(l.amount_minor <= 0) AS has_nonpositive_line,
    bool_or(coalesce((l.line->>'is_discount')::boolean, false))
      AS has_discount_flag,
    bool_or(
      l.amount_minor < 0
      AND coalesce((l.line->>'is_discount')::boolean, false)
    ) AS has_negative_discount_flag,
    bool_or(NOT l.selection_recorded) AS has_unrecorded_tax_selection,
    coalesce(sum(l.amount_minor), 0) AS line_net_sum
  FROM invoices i
  LEFT JOIN lines l ON l.id = i.id
  GROUP BY i.id, i.total_minor, i.tax_minor
),
credits AS (
  SELECT
    credits_invoice_id AS invoice_id,
    sum(total_minor)::bigint AS credited_minor
  FROM public.rental_invoices
  WHERE kind = 'credit_note'
    AND status = 'issued'
    AND credits_invoice_id IS NOT NULL
  GROUP BY credits_invoice_id
)
SELECT
  '03_signed_and_line_facts' AS result,
  count(*) AS issued_invoices,
  count(*) FILTER (WHERE s.has_negative_line) AS invoices_with_negative_lines,
  count(*) FILTER (WHERE s.has_zero_net_line) AS invoices_with_zero_net_lines,
  count(*) FILTER (WHERE s.has_nonpositive_line) AS invoices_with_signed_or_zero_lines,
  count(*) FILTER (WHERE s.has_discount_flag) AS invoices_with_discount_flag,
  count(*) FILTER (
    WHERE s.has_negative_discount_flag
  ) AS invoices_with_negative_discount_flag,
  count(*) FILTER (
    WHERE s.line_count = 0
       OR s.has_unrecorded_tax_selection
       OR s.line_net_sum <> s.total_minor - s.tax_minor
  ) AS invoices_with_incomplete_or_nonreconciling_lines,
  count(*) FILTER (
    WHERE s.has_nonpositive_line
       OR s.line_count = 0
       OR s.has_unrecorded_tax_selection
       OR s.line_net_sum <> s.total_minor - s.tax_minor
  ) AS potentially_restricted_for_partial_allocation,
  count(*) FILTER (
    WHERE (
      s.has_nonpositive_line
      OR s.line_count = 0
      OR s.has_unrecorded_tax_selection
      OR s.line_net_sum <> s.total_minor - s.tax_minor
    )
    AND coalesce(c.credited_minor, 0) < s.total_minor
  ) AS potentially_restricted_with_remaining_balance,
  coalesce(sum(s.total_minor) FILTER (
    WHERE s.has_nonpositive_line
       OR s.line_count = 0
       OR s.has_unrecorded_tax_selection
       OR s.line_net_sum <> s.total_minor - s.tax_minor
  ), 0)::bigint AS gross_minor_in_potentially_restricted_cohort
FROM line_summary s
LEFT JOIN credits c ON c.invoice_id = s.id;

-- 04. Payment and deposit activity for rentals with an unattributed credit
-- and a remaining invoice balance. Aggregate only.
WITH invoices AS (
  SELECT id, rental_id, total_minor
  FROM public.rental_invoices
  WHERE kind = 'invoice' AND status = 'issued'
),
credits AS (
  SELECT
    credits_invoice_id AS invoice_id,
    sum(total_minor)::bigint AS credited_minor,
    bool_or(
      snapshot #>> '{credit_tax_document,tax_attribution}'
        IS DISTINCT FROM 'line_allocated'
    ) AS has_unattributed_credit
  FROM public.rental_invoices
  WHERE kind = 'credit_note'
    AND status = 'issued'
    AND credits_invoice_id IS NOT NULL
  GROUP BY credits_invoice_id
),
affected_rentals AS (
  SELECT DISTINCT i.rental_id
  FROM invoices i
  JOIN credits c ON c.invoice_id = i.id
  WHERE c.has_unattributed_credit
    AND c.credited_minor < i.total_minor
)
SELECT
  '04_related_payment_activity' AS result,
  p.purpose,
  p.direction,
  count(*) AS payment_rows,
  coalesce(sum(p.amount_minor), 0)::bigint AS amount_minor,
  count(*) FILTER (
    WHERE p.voided_at IS NOT NULL
  ) AS voided_payment_rows
FROM public.payments p
JOIN affected_rentals r ON r.rental_id = p.rental_id
GROUP BY p.purpose, p.direction
ORDER BY p.purpose, p.direction;

ROLLBACK;
```


## Supplemental query for the signed-line cohort

This standalone query groups results by currency, isolates invoices with negative lines and remaining creditable balance, and separates incomplete tax metadata from arithmetically non-reconciling lines. Payment and deposit activity is aggregated for those rentals. Read-only only.

```sql
BEGIN TRANSACTION READ ONLY;
WITH inv AS (
  SELECT id, rental_id, currency, total_minor, tax_minor, snapshot,
         jsonb_array_length(CASE WHEN jsonb_typeof(snapshot->'lines')='array'
           THEN snapshot->'lines' ELSE '[]'::jsonb END) line_count
  FROM public.rental_invoices WHERE kind='invoice' AND status='issued'
), line AS (
  SELECT i.id,i.rental_id,i.currency,i.total_minor,i.tax_minor,
         x.value line,
         CASE WHEN jsonb_typeof(x.value->'amount_minor')='number'
           THEN (x.value->>'amount_minor')::numeric END amount_minor,
         coalesce((x.value->>'tax_selection_recorded')::boolean,false) selection_recorded,
         CASE WHEN jsonb_typeof(x.value->'tax_components')='array'
           THEN jsonb_array_length(x.value->'tax_components') ELSE 0 END component_count,
         CASE WHEN jsonb_typeof(x.value->'tax_components')='array' THEN
           (SELECT coalesce(sum((c.value->>'tax_minor')::numeric),0)
            FROM jsonb_array_elements(x.value->'tax_components') c(value)) ELSE 0 END component_tax
  FROM inv i CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(i.snapshot->'lines')='array'
      THEN i.snapshot->'lines' ELSE '[]'::jsonb END) x(value)
), ls AS (
  SELECT i.id,i.rental_id,i.currency,i.total_minor,i.tax_minor,i.line_count,
    count(l.line) lines_seen,
    coalesce(sum(l.amount_minor),0) line_net,
    coalesce(sum(l.component_tax),0) line_tax,
    bool_or(l.amount_minor<0) has_negative,
    bool_or(l.amount_minor=0) has_zero,
    bool_or(l.amount_minor<=0) has_signed_or_zero,
    bool_or(NOT l.selection_recorded) missing_selection,
    bool_or(l.amount_minor<0 AND l.component_count>0) negative_with_tax_components,
    bool_or(l.amount_minor<0 AND l.component_count=0) negative_without_tax_components,
    bool_or(l.amount_minor>0 AND NOT l.selection_recorded) positive_missing_selection
  FROM inv i LEFT JOIN line l ON l.id=i.id
  GROUP BY i.id,i.rental_id,i.currency,i.total_minor,i.tax_minor,i.line_count
), cr AS (
  SELECT credits_invoice_id invoice_id,count(*) credit_count,
    sum(total_minor)::bigint credited_minor,
    bool_or(snapshot#>>'{credit_tax_document,tax_attribution}' IS DISTINCT FROM 'line_allocated') has_unattributed
  FROM public.rental_invoices WHERE kind='credit_note' AND status='issued'
    AND credits_invoice_id IS NOT NULL GROUP BY credits_invoice_id
), cohort AS (
  SELECT s.*,coalesce(c.credit_count,0) credit_count,
    coalesce(c.credited_minor,0) credited_minor,
    coalesce(c.has_unattributed,false) has_unattributed,
    greatest(s.total_minor-coalesce(c.credited_minor,0),0)::bigint remaining_minor,
    (s.lines_seen=0 OR s.line_net<>s.total_minor-s.tax_minor) genuine_net_recon_failure,
    (s.line_tax<>s.tax_minor) genuine_tax_recon_failure
  FROM ls s LEFT JOIN cr c ON c.invoice_id=s.id
), target AS (
  SELECT * FROM cohort WHERE has_negative AND remaining_minor>0
), rental_set AS (
  SELECT DISTINCT rental_id,currency FROM target
), pay AS (
  SELECT r.currency,p.purpose,p.direction,count(*) payment_rows,
    coalesce(sum(p.amount_minor),0)::bigint amount_minor,
    count(*) FILTER(WHERE p.voided_at IS NOT NULL) voided_rows
  FROM rental_set r JOIN public.payments p ON p.rental_id=r.rental_id
  GROUP BY r.currency,p.purpose,p.direction
)
SELECT 'signed_cohort_by_currency' result,currency,
  count(*) invoice_count,
  count(*) FILTER(WHERE has_negative) invoices_with_negative_lines,
  count(*) FILTER(WHERE has_zero) invoices_with_zero_net_lines,
  count(*) FILTER(WHERE has_unattributed) invoices_with_unattributed_credit,
  count(*) FILTER(WHERE missing_selection OR lines_seen<>line_count) invoices_missing_selection_or_lines,
  count(*) FILTER(WHERE genuine_net_recon_failure) genuine_net_reconciliation_failures,
  count(*) FILTER(WHERE genuine_tax_recon_failure) genuine_tax_component_reconciliation_failures,
  count(*) FILTER(WHERE negative_with_tax_components) negative_lines_with_recorded_tax_components,
  count(*) FILTER(WHERE negative_without_tax_components) negative_lines_without_recorded_tax_components,
  count(*) FILTER(WHERE positive_missing_selection) positive_lines_missing_selection,
  count(*) FILTER(WHERE credit_count>0) invoices_with_prior_credits,
  sum(credit_count)::bigint prior_credit_note_count,
  sum(credited_minor)::bigint prior_credit_minor,
  sum(remaining_minor)::bigint remaining_creditable_minor,
  sum(total_minor)::bigint original_gross_minor,
  sum(tax_minor)::bigint original_tax_minor
FROM target GROUP BY currency ORDER BY currency;

WITH inv AS (
  SELECT id,rental_id,currency,total_minor,tax_minor,snapshot
  FROM public.rental_invoices WHERE kind='invoice' AND status='issued'
), ln AS (
  SELECT i.id,i.rental_id,i.currency,i.total_minor,i.tax_minor,
    bool_or(CASE WHEN jsonb_typeof(x.value->'amount_minor')='number'
       THEN (x.value->>'amount_minor')::numeric<0 ELSE false END) has_negative
  FROM inv i CROSS JOIN LATERAL jsonb_array_elements(CASE
    WHEN jsonb_typeof(i.snapshot->'lines')='array' THEN i.snapshot->'lines'
    ELSE '[]'::jsonb END) x(value)
  GROUP BY i.id,i.rental_id,i.currency,i.total_minor,i.tax_minor
), cr AS (
  SELECT credits_invoice_id id,sum(total_minor)::bigint credited_minor
  FROM public.rental_invoices WHERE kind='credit_note' AND status='issued'
    AND credits_invoice_id IS NOT NULL GROUP BY credits_invoice_id
), affected AS (
  SELECT DISTINCT l.rental_id,l.currency FROM ln l LEFT JOIN cr c ON c.id=l.id
  WHERE l.has_negative AND coalesce(c.credited_minor,0)<l.total_minor
)
SELECT 'signed_cohort_payment_and_deposit_activity' result,a.currency,
  p.purpose,p.direction,count(*) payment_rows,
  sum(p.amount_minor)::bigint amount_minor,
  count(*) FILTER(WHERE p.voided_at IS NOT NULL) voided_rows
FROM affected a JOIN public.payments p ON p.rental_id=a.rental_id
GROUP BY a.currency,p.purpose,p.direction ORDER BY a.currency,p.purpose,p.direction;
ROLLBACK;
```

Interpretation: only invoices with an actual negative snapshot line and positive remaining creditable gross are selected. Missing selection markers are reported separately from net and component-tax reconciliation failures. Currency groups must remain separate. Payment rows are not equivalent to invoice settlement or customer-credit balances. A result with metadata missing does not prove a signed tax component existed; compare signed lines with immutable component facts. Query results are staging data classifications, not authorization to post corrections.
