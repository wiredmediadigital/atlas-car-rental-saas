// @vitest-environment node
/**
 * The purge: the one irreversible thing on this branch.
 *
 * What these tests hold in place, in order of how badly it would hurt to lose it:
 *
 *   * a claim is exclusive and only succeeds for an agency that is due;
 *   * the storage keys are written down BEFORE any row is deleted;
 *   * no row naming the agency survives, in any table, except the billing and
 *     evidence records that must;
 *   * the organization row itself survives, as a tombstone with the legal name;
 *   * another agency is untouched;
 *   * the evidence record holds counts and never content.
 *
 * The harness is a single connection, so the race between a restore and a claim
 * cannot be run here. That one is held by construction: the claim takes the row
 * lock as its first statement, and a structural test below pins that order.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { STORAGE_BUCKETS } from '../functions/_shared/account-closure'
import { MIGRATIONS_DIR, TestDatabase, migrationFiles, signUp } from './support/harness'

let db: TestDatabase
let seq = 0

const SECRET_NAME = 'Zephyrine Quillfeather'
const SECRET_EMAIL = 'zephyrine.quillfeather@private.test'

interface Agency {
  organizationId: string
  owner: string
  legalName: string | null
  name: string
}

interface Seeded extends Agency {
  customerId: string
  vehicleId: string
  rentalId: string
  expenseId: string
  voidedExpenseId: string
  agreementId: string
  connectionId: string
  keys: { bucket: string; key: string }[]
}

async function one<T>(query: string, params: unknown[] = []): Promise<T> {
  const [row] = await db.sql<T>(query, params)
  if (!row) throw new Error(`No row returned by: ${query}`)
  return row
}

async function newAgency(label: string, legalName: string | null): Promise<Agency> {
  seq += 1
  const name = `${label} ${seq}`
  const user = await signUp(db, {
    email: `owner${seq}@purge.test`,
    fullName: SECRET_NAME,
    organizationName: name,
    currency: 'EUR',
    timeZone: 'Europe/Paris',
  })
  if (!user.organizationId) throw new Error('provisioning failed')
  await db.sql(
    `update public.organizations
        set legal_name = $2, tax_identifier = 'FR123456789', email = $3, phone = '+33 1 23 45 67 89',
            website = 'https://agency.test', address_line1 = '1 Rue Privee', city = 'Paris',
            postal_code = '75001', region = 'IDF', country_code = 'FR',
            logo_path = $4
      where id = $1`,
    [user.organizationId, legalName, SECRET_EMAIL, `${user.organizationId}/logo.png`],
  )
  return { organizationId: user.organizationId, owner: user.userId, legalName, name }
}

/**
 * One row in every table the purge is meant to empty, so that "no row is left"
 * is a statement about every table and not about the ones that were easy to fill.
 */
async function seed(agency: Agency): Promise<Seeded> {
  const org = agency.organizationId
  const keys: { bucket: string; key: string }[] = []
  const at = (bucket: string, rest: string) => {
    const key = `${org}/${rest}`
    keys.push({ bucket, key })
    return key
  }

  const customer = await one<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name, email)
     values ($1, 'Zephyrine', 'Quillfeather', $2) returning id`,
    [org, SECRET_EMAIL],
  )
  await db.sql(
    `insert into public.customer_documents
       (organization_id, customer_id, document_type, document_number, file_path, file_mime_type)
     values ($1, $2, 'passport', 'P-SECRET-1', $3, 'image/jpeg'),
            ($1, $2, 'national_id', 'N-SECRET-2', $4, 'image/jpeg')`,
    [
      org,
      customer.id,
      at('customer-documents', 'passport.jpg'),
      at('customer-documents', 'dl.jpg'),
    ],
  )

  // Somebody once asked to see one of those numbers. The record of that is
  // tenant-owned and personal, so it leaves with the agency. It points at the
  // document it was about, so it is purged before one.
  await db.sql(
    `insert into public.customer_document_reveals
       (organization_id, customer_id, document_id, actor_id)
     select $1, $2, d.id, $3
       from public.customer_documents d
      where d.organization_id = $1 and d.document_type = 'passport'`,
    [org, customer.id, agency.owner],
  )

  // The authorization that permitted a historical customer import. Tenant-owned
  // provenance, so it leaves with the agency.
  await db.sql(
    `insert into public.customer_import_sessions
       (organization_id, reason, opened_by, expires_at)
     values ($1, 'Historical customer book migration', $2, now() + interval '1 hour')`,
    [org, agency.owner],
  )

  const vehicle = await one<{ id: string }>(
    // The category text resolves to a vehicle_categories row, which is itself
    // tenant-owned and has to be purged with everything else.
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency, daily_rate_minor, category)
     values ($1, 'Peugeot', '208', 'AB-123-CD', 'EUR', 5000, 'Purge fixture class') returning id`,
    [org],
  )
  await db.sql(
    `insert into public.vehicle_documents (organization_id, vehicle_id, document_type, file_path)
     values ($1, $2, 'insurance', $3)`,
    [org, vehicle.id, at('vehicle-documents', 'insurance.pdf')],
  )
  await db.sql(
    `insert into public.vehicle_images
       (organization_id, vehicle_id, storage_path, thumbnail_path, content_type, byte_size)
     values ($1, $2, $3, $4, 'image/jpeg', 1000)`,
    [org, vehicle.id, at('vehicle-photos', 'front.jpg'), at('vehicle-photos', 'front-thumb.jpg')],
  )
  /*
   * One operational failure, so the table's emptiness after the purge proves
   * something. P-9 counts them per agency, and an agency that has had one is
   * the ordinary case rather than the exotic one.
   */
  await db.sql(
    `insert into public.operational_events (organization_id, occurred_hour, surface, code, message)
     values ($1, date_trunc('hour', now()), 'rentals.detail', '42501', 'Rental not found.')`,
    [org],
  )
  /*
   * A retired setting's last value. The mileage retirement (20270207100000)
   * writes one of these per agency that had a value, so an agency that has
   * been through that upgrade carries one and the purge has to take it.
   */
  await db.sql(
    `insert into public.retired_setting_audit
       (organization_id, setting_key, retired_value, retired_in_migration, note)
     values ($1, 'rental_policies.default_included_distance', '0', '20270207100000',
             'Seeded purge fixture')`,
    [org],
  )
  /*
   * A retired vehicle, on a second car. The disposal holds its vehicle with
   * `on delete restrict`, so an agency that has ever sold a car exercises
   * ordering the first one would not.
   */
  const retired = await one<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, odometer, daily_rate_minor,
        archived_at, status)
     values ($1, 'Fiat', 'Panda', $2, 'EUR', 90000, 2500, now(), 'unavailable')
     returning id`,
    [org, `SOLD-${org.slice(0, 6)}`],
  )
  await db.sql(
    `insert into public.vehicle_disposals
       (organization_id, vehicle_id, method, disposed_on, proceeds_minor, proceeds_currency,
        counterparty, recorded_by)
     values ($1, $2, 'sold', current_date - 7, 250000, 'EUR', 'Trade buyer', $3)`,
    [org, retired.id, agency.owner],
  )

  const rental = await one<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status)
     values ($1, $2, $3, now() - interval '2 days', now() + interval '2 days', 'EUR', 'active')
     returning id`,
    [org, vehicle.id, customer.id],
  )
  // Keep this purge fixture representative of the assignment schema. The
  // correction is intentionally meaningful: purge isolation must prove that
  // assignment corrections for both the target and control agencies vanish.
  const assignment = await one<{ id: string }>(
    `insert into public.rental_vehicle_assignments
       (organization_id, rental_id, vehicle_id, sequence_no, state, reason,
        scheduled_starts_at, scheduled_ends_at, started_at)
     values ($1, $2, $3, 1, 'in_custody', 'initial',
             now() - interval '2 days', now() + interval '2 days',
             now() - interval '2 days')
     returning id`,
    [org, rental.id, vehicle.id],
  )
  await db.sql(
    `insert into public.rental_assignment_corrections
       (organization_id, assignment_id, field_name, original_value,
        proposed_value, reason, evidence_reference, recorded_by)
     values ($1, $2, 'vehicle_id', jsonb_build_object('vehicle_id', $3::text),
             jsonb_build_object('vehicle_id', $3::text),
             'seeded purge correction fixture', 'test-fixture', $4)`,
    [org, assignment.id, vehicle.id, agency.owner],
  )
  const inspection = await one<{ id: string }>(
    `insert into public.rental_vehicle_inspections
       (organization_id, rental_id, assignment_id, phase, odometer,
        fuel_percent, notes, recorded_by)
     values ($1, $2, $3, 'pickup', 10000, 75,
             'seeded purge inspection fixture', $4)
     returning id`,
    [org, rental.id, assignment.id, agency.owner],
  )
  await db.sql(
    `insert into public.rental_assignment_backfill_anomalies
       (organization_id, rental_id, anomaly_code, severity, details)
     values ($1, $2, 'existing_assignment_mismatch', 'warning',
             jsonb_build_object('source', 'purge-fixture'))`,
    [org, rental.id],
  )
  const line = await one<{ id: string }>(
    `insert into public.rental_line_items (organization_id, rental_id, description, amount_minor, currency)
     values ($1, $2, 'Extra driver', 1500, 'EUR') returning id`,
    [org, rental.id],
  )
  // DR-D catalogue rows and their immutable rental attribution belong to the
  // agency and must be included in the account-closure purge contract.
  const tax = await one<{ id: string }>(
    `insert into public.organization_taxes (organization_id, tax_code)
     values ($1, 'purge-fixture') returning id`,
    [org],
  )
  const product = await one<{ id: string }>(
    `insert into public.optional_products
       (organization_id, name, charge_kind, lifecycle_class, unit_price_minor,
        currency, pricing_basis, created_by, updated_by)
     values ($1, 'Purge fixture product', 'other', 'standard', 1500,
             'EUR', 'per_unit', $2, $2) returning id`,
    [org, agency.owner],
  )
  await db.sql(
    `insert into public.optional_product_taxes
       (organization_id, optional_product_id, tax_id, component_order)
     values ($1, $2, $3, 0)`,
    [org, product.id, tax.id],
  )
  // The applicability list hangs off both the product and the vehicle, so it
  // has to be purged before either of them.
  await db.sql(
    `insert into public.optional_product_vehicles
       (organization_id, optional_product_id, vehicle_id, created_by)
     values ($1, $2, $3, $4)`,
    [org, product.id, vehicle.id, agency.owner],
  )
  await db.sql(
    `insert into public.rental_line_item_optional_products
       (line_item_id, organization_id, rental_id, selection_id, product_id,
        product_name, charge_kind, lifecycle_class, pricing_basis,
        unit_price_minor, currency, quantity, service_starts_at, service_ends_at,
        billable_days, selection_at)
     values ($1, $2, $3, $1, $4, 'Purge fixture product',
             'other', 'standard', 'per_unit', 1500, 'EUR', 1,
             now() - interval '2 days', now() + interval '2 days', 1, now())`,
    [line.id, org, rental.id, product.id],
  )
  // The protection decision history. Append-only and written only by the
  // projection, so it is seeded directly, and it references the rental, the
  // product and the line item -- which is why it is purged before all three.
  await db.sql(
    `insert into public.rental_protection_decision_events
       (organization_id, rental_id, from_decision, to_decision,
        protection_package_id, protection_terms, line_item_id, recorded_by)
     values ($1, $2, 'not_recorded', 'accepted', $3, '{"source":"purge fixture"}'::jsonb, $4, $5)`,
    [org, rental.id, product.id, line.id, agency.owner],
  )
  /*
   * A proposed charge. It is never written by a client -- the table has no
   * insert grant for anybody -- so it is seeded directly, like the two above.
   * It references the rental and the line item, which is why it is purged
   * before both.
   */
  await db.sql(
    `insert into public.rental_proposed_charges
       (organization_id, rental_id, source, kind, status, description,
        quantity, unit_amount_minor, proposed_amount_minor, currency, is_taxable, basis)
     values ($1, $2, 'fuel_shortfall', 'fuel', 'proposed',
             'Purge fixture fuel shortfall', 10, 100, 1000, 'EUR', true,
             '{"source":"purge fixture"}'::jsonb)`,
    [org, rental.id],
  )
  /*
   * A pricing amendment, which carries an organization_id and therefore has to
   * be purged. Written here directly because the table has no insert grant for
   * anybody: only app.record_rental_pricing_amendment writes it, and this
   * fixture runs as the owner.
   */
  await db.sql(
    `insert into public.rental_pricing_amendments
       (organization_id, rental_id, line_item_id, kind,
        previous_amount_minor, revised_amount_minor, currency, changes, amended_by)
     values ($1, $2, $3, 'reprice', 1500, 2500, 'EUR',
             jsonb_build_object('total_minor', jsonb_build_object('from', 1500, 'to', 2500)), $4)`,
    [org, rental.id, line.id, agency.owner],
  )
  /*
   * An authorization to return deposit money, which carries an organization_id
   * and so has to be purged. Written directly for the same reason as the
   * amendment above: the table has no insert grant for anybody, only the
   * authorized functions write it, and this fixture runs as the owner.
   *
   * It exists here so the purge test proves something. A table that is empty
   * when the purge runs cannot demonstrate that the purge emptied it.
   */
  await db.sql(
    `insert into public.rental_deposit_releases
       (organization_id, rental_id, amount_minor, currency, reason, authorized_by)
     values ($1, $2, 1000, 'EUR', 'Closure fixture', $3)`,
    [org, rental.id, agency.owner],
  )
  await db.sql(
    `insert into public.rental_deposit_requirement_adjustments
       (organization_id, rental_id, previous_minor, required_minor, adjustment_kind, reason, actor_id)
     values ($1, $2, 0, 1000, 'adjust', 'Closure fixture', $3)`,
    [org, rental.id, agency.owner],
  )
  /*
   * A corrected return reading, for the same reason: WP9 preserves what the
   * odometer said before somebody put it right, and a closing agency's
   * records include that.
   *
   * Written directly, like the two above: the table has no insert grant for
   * anybody, only public.rental_correct_return_odometer writes it, and this
   * fixture runs as the owner.
   */
  await db.sql(
    `insert into public.rental_odometer_corrections
       (organization_id, rental_id, previous_odometer, corrected_odometer,
        line_item_id, amount_minor, currency, reason, corrected_by)
     values ($1, $2, 51000, 50600, $3, -1000, 'EUR', 'Closure fixture', $4)`,
    [org, rental.id, line.id, agency.owner],
  )

  /*
   * An incident and the repair it led to, each with a private document.
   *
   * These carry an organization_id and sit in private buckets, so a purge that
   * skipped them would leave a closed agency's damage reports and service
   * invoices behind — the files, not only the rows.
   */
  const incident = await one<{ id: string }>(
    `insert into public.incidents
       (organization_id, incident_type, vehicle_id, rental_id, occurred_at, description, reported_by)
     values ($1, 'vehicle_damage', $2, $3, now() - interval '3 days',
             'Seeded purge incident fixture', $4)
     returning id`,
    [org, vehicle.id, rental.id, agency.owner],
  )
  await db.sql(
    `insert into public.incident_attachments
       (organization_id, incident_id, kind, storage_path, file_name, content_type, byte_size, uploaded_by)
     values ($1, $2, 'document', $3, 'incident-report.pdf', 'application/pdf', 2048, $4)`,
    [
      org,
      incident.id,
      at('incident-documents', `${incident.id}/incident-report.pdf`),
      agency.owner,
    ],
  )
  /*
   * A damage assessment, which points at the incident above and at the rental.
   * This one raised no charge -- the protection covered it in full -- which is
   * precisely the row that would be missed if the purge inventory only knew
   * about proposals.
   */
  await db.sql(
    `insert into public.rental_damage_assessments
       (organization_id, rental_id, incident_id, assessed_amount_minor, currency,
        protection_decision, excess_caps_liability, excess_minor,
        customer_liable_minor, covered_by_protection_minor, capped_at_excess,
        assessment_notes, assessed_by)
     values ($1, $2, $3, 35000, 'EUR', 'accepted', true, 0, 0, 35000, true,
             'Seeded purge assessment fixture', $4)`,
    [org, rental.id, incident.id, agency.owner],
  )
  const maintenance = await one<{ id: string }>(
    `insert into public.maintenance_records
       (organization_id, vehicle_id, title, category, currency, incident_id, created_by)
     values ($1, $2, 'Seeded purge maintenance fixture', 'bodywork_collision', 'EUR', $3, $4)
     returning id`,
    [org, vehicle.id, incident.id, agency.owner],
  )
  await db.sql(
    `insert into public.maintenance_documents
       (organization_id, maintenance_id, storage_path, file_name, content_type, byte_size, uploaded_by)
     values ($1, $2, $3, 'service-invoice.pdf', 'application/pdf', 4096, $4)`,
    [
      org,
      maintenance.id,
      at('maintenance-documents', `${maintenance.id}/service-invoice.pdf`),
      agency.owner,
    ],
  )

  // A request from the public booking page: a stranger's contact details, which
  // is exactly the kind of row closure exists to remove.
  await db.sql(
    `insert into public.booking_leads
       (organization_id, vehicle_id, starts_at, ends_at, full_name, email,
        currency, daily_rate_minor, billable_days, quoted_total_minor)
     values ($1, $2, now() + interval '10 days', now() + interval '14 days',
             'Enquiring Person', 'enquiry@example.test', 'EUR', 4500, 4, 18000)`,
    [org, vehicle.id],
  )
  await db.sql(
    `insert into public.payments (organization_id, rental_id, customer_id, amount_minor, currency)
     values ($1, $2, $3, 2500, 'EUR')`,
    [org, rental.id, customer.id],
  )
  /*
   * The half of a deposit deduction that points at the charge it settled.
   * `payments.settles_line_item_id` holds `rental_line_items` with `on delete
   * restrict`, so an agency that ever deducted a deposit from a charge could
   * not be purged while payments were deleted after charges. The fixture did
   * not have one, which is exactly why nobody noticed. It has one now.
   */
  await db.sql(
    `insert into public.payments (organization_id, rental_id, customer_id, amount_minor,
       currency, settles_line_item_id)
     values ($1, $2, $3, 1500, 'EUR', $4)`,
    [org, rental.id, customer.id, line.id],
  )
  await db.sql(
    `insert into public.rental_drivers (organization_id, rental_id, customer_id) values ($1, $2, $3)`,
    [org, rental.id, customer.id],
  )
  /*
   * Linked to its inspection and assignment, which is what a condition photo
   * taken during a real hand-over looks like. Both links are `on delete
   * restrict`, and an unlinked photo exercises neither.
   */
  await db.sql(
    `insert into public.rental_condition_photos
       (organization_id, rental_id, phase, storage_path, content_type, byte_size,
        assignment_id, inspection_id)
     values ($1, $2, 'pickup', $3, 'image/jpeg', 1000, $4, $5)`,
    [org, rental.id, at('rental-documents', 'pickup.jpg'), assignment.id, inspection.id],
  )
  await db.sql(
    `insert into public.rental_contracts
       (organization_id, rental_id, version, contract_number, snapshot,
        renter_signature_path, agency_signature_path, pdf_path)
     values ($1, $2, 1, $3, '{}'::jsonb, $4, $5, $6)`,
    [
      org,
      rental.id,
      `C-${org.slice(0, 8)}`,
      at('rental-documents', 'renter.png'),
      at('rental-documents', 'agency.png'),
      at('rental-documents', 'contract.pdf'),
    ],
  )

  // An issued invoice and an allocation against it, so the purge is asked to
  // empty two tables whose triggers refuse every ordinary delete. Both rely
  // on the same exemption: the transaction-local `app.account_purge`
  // setting, which only app.organization_purge_data sets and no client can
  // manufacture. Inserted directly rather than through the RPCs, because
  // what is under test is the purge, not how the rows came to exist.
  const invoice = await one<{ id: string }>(
    `insert into public.rental_invoices
       (organization_id, rental_id, kind, status, version, document_number,
        snapshot, currency, subtotal_minor, tax_minor, total_minor, issued_at)
     values ($1, $2, 'invoice', 'issued', 1, $3, '{}'::jsonb, 'EUR', 1000, 0, 1000, now())
     returning id`,
    [org, rental.id, `INV-${org.slice(0, 8)}`],
  )
  const allocated = await one<{ id: string }>(
    `insert into public.payments
       (organization_id, rental_id, customer_id, amount_minor, currency)
     values ($1, null, $2, 1000, 'EUR') returning id`,
    [org, customer.id],
  )
  await db.sql(
    `insert into public.payment_allocations
       (organization_id, payment_id, invoice_id, amount_minor, currency)
     values ($1, $2, $3, 1000, 'EUR')`,
    [org, allocated.id, invoice.id],
  )

  const category = await one<{ id: string }>(
    `select id from public.expense_categories where organization_id = $1 limit 1`,
    [org],
  )
  const vendor = await one<{ id: string }>(
    `insert into public.expense_vendors (organization_id, name) values ($1, 'Garage') returning id`,
    [org],
  )
  const expense = await one<{ id: string }>(
    `insert into public.expenses
       (organization_id, category_id, vendor_id, allocation, amount_minor, currency, incurred_on)
     values ($1, $2, $3, 'overhead', 1000, 'EUR', current_date) returning id`,
    [org, category.id, vendor.id],
  )
  const voided = await one<{ id: string }>(
    `insert into public.expenses
       (organization_id, category_id, allocation, amount_minor, currency, incurred_on)
     values ($1, $2, 'overhead', 2000, 'EUR', current_date) returning id`,
    [org, category.id],
  )
  await db.sql(
    `update public.expenses set status = 'voided', voided_at = now(), void_reason = 'test' where id = $1`,
    [voided.id],
  )
  await db.sql(
    `insert into public.expense_attachments
       (organization_id, expense_id, kind, storage_path, file_name, content_type, byte_size)
     values ($1, $2, 'receipt', $3, 'r.pdf', 'application/pdf', 100)`,
    [org, expense.id, at('expense-receipts', 'receipt.pdf')],
  )
  await db.sql(
    `insert into public.expense_change_events (organization_id, expense_id, changes)
     values ($1, $2, '{}'::jsonb)`,
    [org, expense.id],
  )

  const lender = await one<{ id: string }>(
    `insert into public.lenders (organization_id, name) values ($1, 'Bank') returning id`,
    [org],
  )
  const agreement = await one<{ id: string }>(
    `insert into public.financing_agreements
       (organization_id, vehicle_id, lender_id, mode, currency, installment_amount_minor,
        installments_count, first_payment_on, schedule_anchor_day, starts_on, agreement_status)
     values ($1, $2, $3, 'simple', 'EUR', 100000, 2, '2032-01-10'::date, 10,
             '2032-01-01'::date, 'active')
     returning id`,
    [org, vehicle.id, lender.id],
  )
  const [installments] = await db.sql<{ n: number }>(
    `select count(*)::int as n from public.financing_installments where agreement_id = $1`,
    [agreement.id],
  )
  if (!installments || installments.n === 0) {
    await db.sql(
      `insert into public.financing_installments
         (organization_id, agreement_id, sequence, due_on, expected_total_minor)
       values ($1, $2, 1, '2032-01-10', 100000)`,
      [org, agreement.id],
    )
  }
  await db.sql(
    `insert into public.financing_payments
       (organization_id, agreement_id, paid_on, currency, amount_minor,
        principal_minor, interest_minor, fees_minor, unallocated_minor)
     values ($1, $2, '2032-01-10', 'EUR', 50000, 50000, 0, 0, 0)`,
    [org, agreement.id],
  )
  await db.sql(
    `insert into public.financing_documents
       (organization_id, agreement_id, storage_path, file_name, content_type, byte_size)
     values ($1, $2, $3, 'a.pdf', 'application/pdf', 100)`,
    [org, agreement.id, at('financing-documents', 'agreement.pdf')],
  )
  await db.sql(
    `insert into public.financing_change_events (organization_id, agreement_id) values ($1, $2)`,
    [org, agreement.id],
  )

  const connection = await one<{ id: string }>(
    `insert into public.gps_provider_connections (organization_id, provider, label, base_url, created_by)
     values ($1, 'wialon', 'Wialon', 'https://hst-api.wialon.com', $2) returning id`,
    [org, agency.owner],
  )
  await db.sql(`select public.gps_store_credential($1, 'provider-token-secret')`, [connection.id])
  const unit = await one<{ id: string }>(
    `insert into public.gps_units (organization_id, connection_id, external_id, name)
     values ($1, $2, 'u-1', 'Unit 1') returning id`,
    [org, connection.id],
  )
  await db.sql(
    `insert into public.gps_positions (unit_id, organization_id, observed_at) values ($1, $2, now())`,
    [unit.id, org],
  )
  await db.sql(
    `insert into public.gps_unit_assignments (organization_id, vehicle_id, unit_id)
     values ($1, $2, $3)`,
    [org, vehicle.id, unit.id],
  )
  await db.sql(
    `insert into public.gps_sync_runs (organization_id, connection_id, started_at, outcome)
     values ($1, $2, now(), 'success')`,
    [org, connection.id],
  )
  await db.sql(`insert into public.gps_rate_limits (connection_id, action) values ($1, 'test')`, [
    connection.id,
  ])

  await db.sql(
    `insert into public.organization_invitations
       (organization_id, email, email_normalized, role, expires_at, token_digest)
     values ($1, 'invitee@private.test', 'invitee@private.test', 'staff',
             now() + interval '7 days', sha256(gen_random_uuid()::text::bytea))`,
    [org],
  )
  await db.sql(
    `insert into public.organization_team_events (organization_id, event) values ($1, 'invitation_created')`,
    [org],
  )
  await db.sql(`select app.record_security_event('factor_enrolled', $1, $2, '{}'::jsonb)`, [
    agency.owner,
    org,
  ])
  const event = await one<{ id: string }>(
    `insert into public.notification_events (organization_id, kind, source_table, source_id)
     values ($1, 'financing_due', 'financing_installments', gen_random_uuid()) returning id`,
    [org],
  )
  await db.sql(
    `insert into public.notification_event_recipients (event_id, user_id) values ($1, $2)`,
    [event.id, agency.owner],
  )
  await db.sql(
    `insert into public.notification_states (organization_id, user_id, fingerprint)
     values ($1, $2, 'fp-1')`,
    [org, agency.owner],
  )
  await db.sql(
    `insert into public.notification_preferences (organization_id, user_id, category)
     values ($1, $2, 'financing')`,
    [org, agency.owner],
  )

  // Objects in Storage that no row points to: an upload whose row was never written.
  await db.sql(`insert into storage.objects (bucket_id, name) values ('customer-documents', $1)`, [
    at('customer-documents', 'orphan-upload.jpg'),
  ])
  // Every other key is deliberately absent from storage.objects: only the rows
  // name it. That is what makes the collection tests prove the row-column
  // branches, and the collect-before-delete order, instead of being satisfied by
  // the prefix scan of storage.objects alone.

  return {
    ...agency,
    customerId: customer.id,
    vehicleId: vehicle.id,
    rentalId: rental.id,
    expenseId: expense.id,
    voidedExpenseId: voided.id,
    agreementId: agreement.id,
    connectionId: connection.id,
    keys,
  }
}

/** A subscription record, so the retained billing tables have something to keep. */
async function seedBilling(orgId: string): Promise<void> {
  await db.sql(`select app.billing_report_platform_state(true, 'test', 'Stripe is configured.')`)
  await db.sql(`select app.billing_claim_customer($1, $2, 'test', 'billing@agency.test')`, [
    orgId,
    `cus_test_${orgId.slice(0, 8)}`,
  ])
}

const requested = (orgId: string, due: boolean) =>
  db.sql(
    `update public.organizations
        set closure_requested_at = now() - interval '31 days',
            closure_requested_by = owner_id_placeholder,
            closure_purge_after = ${due ? "now() - interval '1 day'" : "now() + interval '10 days'"}
      where id = $1`.replace(
      'owner_id_placeholder',
      `(select user_id from public.organization_members where organization_id = $1 and role = 'owner' limit 1)`,
    ),
    [orgId],
  )

/** Gives the agency a subscription; returns a function that moves it to another status. */
async function subscribe(orgId: string, status: string): Promise<(next: string) => Promise<void>> {
  await db.sql(`select app.billing_replace_catalogue($1::jsonb)`, [
    JSON.stringify([
      {
        plan_key: 'standard',
        display_name: 'Standard',
        stripe_price_id: 'price_test_standard',
        currency: 'EUR',
        amount_minor: 4900,
        interval: 'month',
        interval_count: 1,
        mode: 'test',
        sort_order: 0,
      },
    ]),
  ])
  await db.sql(`select app.billing_claim_customer($1, $2, 'test', 'billing@agency.test')`, [
    orgId,
    `cus_test_${orgId.slice(0, 8)}`,
  ])
  const apply = async (next: string) => {
    await db.sql(
      `select app.billing_apply_subscription(
         $1, $2, 'test', $3::public.stripe_subscription_status, 'price_test_standard',
         'EUR', 4900, 'month', 1, 1,
         now() - interval '5 days', now() + interval '25 days',
         false, null, null, null, null, null,
         now(), $4
       )`,
      [
        `sub_test_${orgId.slice(0, 8)}`,
        `cus_test_${orgId.slice(0, 8)}`,
        next,
        `evt_${next}_${orgId.slice(0, 8)}`,
      ],
    )
  }
  await apply(status)
  return apply
}

const claim = async (orgId: string) =>
  (await one<{ ok: boolean }>(`select app.organization_claim_purge($1) as ok`, [orgId])).ok

/** Every table a row naming an organization can live in, other than views. */
async function tablesCarryingOrganizationId(): Promise<string[]> {
  const rows = await db.sql<{ t: string }>(
    `select c.relname as t
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       join pg_attribute a on a.attrelid = c.oid and a.attname = 'organization_id' and not a.attisdropped
      where n.nspname = 'public' and c.relkind in ('r', 'p')
      order by 1`,
  )
  return rows.map((r) => r.t)
}

async function rowsLeft(table: string, orgId: string): Promise<number> {
  const [row] = await db.sql<{ n: number }>(
    `select count(*)::int as n from public.${table} where organization_id = $1`,
    [orgId],
  )
  return Number(row!.n)
}

let a: Seeded
let b: Seeded
let counts: Record<string, number>
let secretIdOfA = ''
let secretIdOfB = ''
let purgeTables: string[]
let retainedTables: string[]

beforeAll(async () => {
  db = await TestDatabase.create()
  a = await seed(await newAgency('Alpha Rentals', 'Alpha Rentals SARL'))
  b = await seed(await newAgency('Bravo Rentals', 'Bravo Rentals SARL'))
  await seedBilling(a.organizationId)
  await seedBilling(b.organizationId)
}, 120_000)

afterAll(async () => {
  await db.close()
})

describe('claiming the purge', () => {
  it('claims an account that is due, and refuses to claim it twice', async () => {
    const early = await newAgency('Early Rentals', null)
    expect(await claim(early.organizationId)).toBe(false) // open

    await requested(early.organizationId, false)
    expect(await claim(early.organizationId)).toBe(false) // suspended, not yet due
    expect(await one(`select app.closure_state_of($1)::text as s`, [early.organizationId])).toEqual(
      { s: 'suspended' },
    )

    await requested(early.organizationId, true)
    expect(await claim(early.organizationId)).toBe(true)
    expect(await one(`select app.closure_state_of($1)::text as s`, [early.organizationId])).toEqual(
      { s: 'purging' },
    )
    expect(await claim(early.organizationId)).toBe(false) // already claimed
  })

  it('keeps each E5 record through the recovery period and fails closed before Storage collection', async () => {
    const cases = [
      'customer_eligibility_commitment_approvals',
      'customer_eligibility_events',
      'customer_identity_decisions',
    ] as const

    for (const table of cases) {
      const agency = await seed(await newAgency(`E5 hold gate ${table}`, null))
      const orgId = agency.organizationId
      if (table === 'customer_eligibility_commitment_approvals') {
        await db.sql(
          `insert into public.customer_eligibility_commitment_approvals
             (organization_id, rental_id, customer_id, reason, actor_id)
           values ($1, $2, $3, 'Synthetic E5 approval history', $4)`,
          [orgId, agency.rentalId, agency.customerId, agency.owner],
        )
      } else if (table === 'customer_eligibility_events') {
        await db.sql(
          `insert into public.customer_eligibility_events
             (organization_id, customer_id, event_kind, previous_state, new_state,
              reason_category, reason, actor_id)
           values ($1, $2, 'status_change', 'can_rent', 'flagged',
                   'other', 'Synthetic E5 eligibility history', $3)`,
          [orgId, agency.customerId, agency.owner],
        )
      } else {
        const matched = await one<{ id: string }>(
          `insert into public.customers (organization_id, first_name, last_name)
           values ($1, 'Other', 'Customer') returning id`,
          [orgId],
        )
        await db.sql(
          `insert into public.customer_identity_decisions
             (organization_id, customer_id, matched_customer_id, match_kind, reason, decided_by)
           values ($1, $2, $3, 'email', 'Synthetic different-person decision', $4)`,
          [orgId, agency.customerId, matched.id, agency.owner],
        )
      }

      await requested(orgId, false)
      expect(await claim(orgId)).toBe(false) // the owner recovery period remains effective
      await requested(orgId, true)
      await db.expectRejection(() => claim(orgId), /legal-retention and hold clearance/i)
      expect(await one(`select app.closure_state_of($1)::text as s`, [orgId])).toEqual({
        s: 'suspended',
      })
      expect(
        await one(`select purge_started_at as p from public.organizations where id = $1`, [orgId]),
      ).toEqual({ p: null })

      // Model a separately reached service-role purge state. The collector is
      // called before the Storage sweep and independently repeats the hold gate.
      await db.sql(`update public.organizations set purge_started_at = now() where id = $1`, [
        orgId,
      ])
      await db.expectRejection(
        () => db.sql(`select app.organization_collect_objects($1)`, [orgId]),
        /legal-retention and hold clearance/i,
      )
      await db.expectRejection(
        () => db.sql(`select app.organization_purge_data($1)`, [orgId]),
        /legal-retention and hold clearance/i,
      )
      expect(await rowsLeft(table, orgId)).toBe(1)
      expect(
        await db.sql(`select 1 from public.account_closure_objects where organization_id = $1`, [
          orgId,
        ]),
      ).toHaveLength(0)
    }
  })

  it('does not let another agency’s E5 records block a tenant with no E5 history', async () => {
    const withHistory = await seed(await newAgency('E5 tenant A', null))
    const withoutHistory = await newAgency('E5 tenant B', null)
    await db.sql(
      `insert into public.customer_eligibility_events
         (organization_id, customer_id, event_kind, previous_state, new_state,
          reason_category, reason, actor_id)
       values ($1, $2, 'status_change', 'can_rent', 'flagged',
               'other', 'Tenant-scoped E5 history', $3)`,
      [withHistory.organizationId, withHistory.customerId, withHistory.owner],
    )
    await requested(withoutHistory.organizationId, true)
    expect(await claim(withoutHistory.organizationId)).toBe(true)
  })

  it('refuses to claim an agency that still has a live subscription', async () => {
    const paying = await newAgency('Paying Rentals', null)
    const id = paying.organizationId
    const setStatus = await subscribe(id, 'active')
    await requested(id, true)

    await db.expectRejection(
      () => db.sql(`select app.organization_claim_purge($1)`, [id]),
      /live subscription/i,
    )
    const [row] = await db.sql<{ p: Date | null }>(
      `select purge_started_at as p from public.organizations where id = $1`,
      [id],
    )
    expect(row!.p).toBeNull()

    await setStatus('canceled')
    expect(await claim(id)).toBe(true)
  })

  it('refuses to purge a live subscription even when the claim was bypassed', async () => {
    const paying = await newAgency('Bypassed Rentals', null)
    const id = paying.organizationId
    await subscribe(id, 'active')
    await requested(id, true)
    // Something other than claim_purge sets purge_started_at.
    await db.sql(`update public.organizations set purge_started_at = now() where id = $1`, [id])

    await db.expectRejection(
      () => db.sql(`select app.organization_purge_data($1)`, [id]),
      /live subscription/i,
    )
    expect(await rowsLeft('organization_members', id)).toBeGreaterThan(0)
  })

  it('will not collect the objects of an agency that is not being purged', async () => {
    const live = await newAgency('Live Rentals', null)
    await db.expectRejection(
      () => db.sql(`select app.organization_collect_objects($1)`, [live.organizationId]),
      /only collected for an agency that is being purged/i,
    )
    await requested(live.organizationId, false)
    await db.expectRejection(
      () => db.sql(`select app.organization_collect_objects($1)`, [live.organizationId]),
      /only collected for an agency that is being purged/i,
    )
    const rows = await db.sql(
      `select 1 from public.account_closure_objects where organization_id = $1`,
      [live.organizationId],
    )
    expect(rows.length).toBe(0)
  })

  it('does not honour app.account_purge for an agency that is not mid-purge', async () => {
    const live = await seed(await newAgency('Forged Rentals', null))
    const voidedId = live.voidedExpenseId
    // Forge the setting for a live agency: the guards must still refuse. Each
    // attempt gets its own transaction, because a refusal aborts the one it is in.
    const forged = async (statement: string, params: unknown[]) => {
      await db.exec(
        `begin; select set_config('app.account_purge', '${live.organizationId}', true);`,
      )
      try {
        await db.sql(statement, params)
      } finally {
        await db.exec(`rollback;`)
      }
    }
    await db.expectRejection(
      () => forged(`delete from public.expenses where id = $1`, [voidedId]),
      /voided expense/i,
    )
    await db.expectRejection(
      () =>
        forged(`delete from public.organization_team_events where organization_id = $1`, [
          live.organizationId,
        ]),
      /cannot be deleted/i,
    )
    await db.expectRejection(
      () =>
        forged(`delete from public.financing_payments where organization_id = $1`, [
          live.organizationId,
        ]),
      /financial history/i,
    )
    await db.expectRejection(
      () => forged(`delete from public.financing_agreements where id = $1`, [live.agreementId]),
      /only a draft agreement/i,
    )
    await db.expectRejection(
      () =>
        forged(`delete from public.notification_events where organization_id = $1`, [
          live.organizationId,
        ]),
      /written by the domain/i,
    )
    // All five guards held: nothing was removed.
    expect(await rowsLeft('expenses', live.organizationId)).toBe(2)
    for (const table of [
      'organization_team_events',
      'financing_payments',
      'financing_agreements',
      'notification_events',
    ]) {
      expect(await rowsLeft(table, live.organizationId), table).toBeGreaterThan(0)
    }
  })

  it('does not claim an agency that does not exist', async () => {
    expect(await claim('00000000-0000-4000-8000-000000000000')).toBe(false)
  })

  it('takes the row lock as its very first statement, before it reads purge_started_at', async () => {
    // The race between a restore and a claim cannot be run on one connection,
    // so the order is pinned here instead: lock, then look.
    const { def } = await one<{ def: string }>(
      `select pg_get_functiondef('app.organization_claim_purge(uuid)'::regprocedure) as def`,
    )
    const body = def.slice(def.toLowerCase().indexOf('\nbegin') + 1)
    const firstStatement = body.replace(/^BEGIN\s*(--[^\n]*\n\s*)*/i, '').trimStart()
    expect(firstStatement).toMatch(/^select[\s\S]*?from public\.organizations[\s\S]*?for update/i)
    const lock = body.search(/for update/i)
    const check = body.search(/purge_started_at is not null/i)
    expect(lock).toBeGreaterThan(-1)
    expect(lock).toBeLessThan(check)
  })

  it('refuses to purge an agency that has not been claimed', async () => {
    const unclaimed = await newAgency('Unclaimed Rentals', null)
    await requested(unclaimed.organizationId, true)
    await db.expectRejection(
      () => db.sql(`select app.organization_purge_data($1)`, [unclaimed.organizationId]),
      /not been claimed|purging/i,
    )
    expect(await rowsLeft('organization_members', unclaimed.organizationId)).toBeGreaterThan(0)
  })

  it('cannot be run by a browser role', async () => {
    for (const fn of [
      'app.organization_claim_purge(uuid)',
      'app.organization_collect_objects(uuid)',
      'app.organization_purge_data(uuid)',
    ]) {
      const [row] = await db.sql<{ a: boolean; b: boolean; c: boolean }>(
        `select has_function_privilege('authenticated', $1, 'EXECUTE') as a,
                has_function_privilege('anon', $1, 'EXECUTE') as b,
                has_function_privilege('service_role', $1, 'EXECUTE') as c`,
        [fn],
      )
      expect(row).toEqual({ a: false, b: false, c: true })
    }
  })
})

describe('purging an agency', () => {
  it('collects a storage key for every uploaded document', async () => {
    await requested(a.organizationId, true)
    expect(await claim(a.organizationId)).toBe(true)

    const total = await one<{ n: number }>(`select app.organization_collect_objects($1) as n`, [
      a.organizationId,
    ])
    const stored = await db.sql<{ bucket: string; storage_key: string }>(
      `select bucket, storage_key from public.account_closure_objects where organization_id = $1`,
      [a.organizationId],
    )

    // Every key the rows name, in the bucket it lives in.
    for (const { bucket, key } of a.keys) {
      expect(stored).toContainEqual({ bucket, storage_key: key })
    }
    // The logo, which lives on the organization row itself.
    expect(stored).toContainEqual({
      bucket: 'organization-logos',
      storage_key: `${a.organizationId}/logo.png`,
    })
    // And nothing that belongs to another agency.
    for (const row of stored) expect(row.storage_key.startsWith(`${a.organizationId}/`)).toBe(true)
    expect(Number(total.n)).toBe(stored.length)

    // Running it again changes nothing.
    await db.sql(`select app.organization_collect_objects($1)`, [a.organizationId])
    const again = await db.sql(
      `select 1 from public.account_closure_objects where organization_id = $1`,
      [a.organizationId],
    )
    expect(again.length).toBe(stored.length)

    /*
     * The two lists have to agree. The sweep deletes only from the buckets in
     * STORAGE_BUCKETS, so a bucket the collector fills but that list omits
     * produces a ledger row nothing can ever sweep: the agency is reported
     * closed with its files still in Storage, and every later run re-lists it
     * as having work pending. Nothing else in the codebase compares them --
     * app.organization_purge_lists_agree covers tables, not buckets.
     */
    for (const bucket of new Set(stored.map((row) => row.bucket))) {
      expect(STORAGE_BUCKETS).toContain(bucket)
    }
  })

  it('purges, and writes the objects down before it deletes the first row', async () => {
    // Throw away the collection above: purge_data must collect for itself.
    await db.sql(`delete from public.account_closure_objects where organization_id = $1`, [
      a.organizationId,
    ])
    // Identify the vault secrets by id, not by value or by total: only an id
    // can tell this agency's secret from another's.
    const secretOf = async (orgId: string) =>
      (
        await one<{ secret_ref: string }>(
          `select secret_ref from public.gps_provider_credentials where organization_id = $1`,
          [orgId],
        )
      ).secret_ref
    secretIdOfA = await secretOf(a.organizationId)
    secretIdOfB = await secretOf(b.organizationId)
    expect(secretIdOfA).not.toBe(secretIdOfB)

    const result = await one<{ counts: Record<string, number> }>(
      `select app.organization_purge_data($1) as counts`,
      [a.organizationId],
    )
    counts = result.counts

    const recorded = await one<{ n: number }>(
      `select count(*)::int as n from public.account_closure_objects where organization_id = $1`,
      [a.organizationId],
    )
    expect(Number(recorded.n)).toBe(a.keys.length + 1)
    // a.keys holds every key named by a row or uploaded as an orphan; the logo is
    // the one key it does not hold, because it is set on the organization row in
    // newAgency, not through seed()'s at() helper. Hence the + 1.

    // Every key the (now deleted) rows named, which the prefix scan cannot have
    // supplied: only the orphan upload is in storage.objects.
    const stored = await db.sql<{ storage_key: string }>(
      `select storage_key from public.account_closure_objects where organization_id = $1`,
      [a.organizationId],
    )
    const keysNow = stored.map((r) => r.storage_key)
    for (const { key } of a.keys) expect(keysNow).toContain(key)
    expect(keysNow).toContain(`${a.organizationId}/logo.png`)
  })

  it('leaves no row in any table carrying this organization_id', async () => {
    const tables = await tablesCarryingOrganizationId()
    const retained = await db.sql<{ t: string[] }>(`select app.organization_retained_tables() as t`)
    retainedTables = retained[0]!.t
    const purged = await db.sql<{ t: string[] }>(`select app.organization_purge_tables() as t`)
    purgeTables = purged[0]!.t

    // Nothing carries the column without being either purged or knowingly kept.
    expect([...purgeTables, ...retainedTables].sort()).toEqual(tables)

    for (const table of purgeTables) {
      expect(await rowsLeft(table, a.organizationId), table).toBe(0)
    }
    // The tables that hang off a purged parent rather than carrying the column.
    const [rest] = await db.sql<{ n: number }>(
      `select (select count(*) from public.notification_event_recipients r
                where r.user_id = $1 and not exists (select 1 from public.notification_events e where e.id = r.event_id))::int
            + (select count(*) from public.gps_rate_limits where connection_id = $2)::int as n`,
      [a.owner, a.connectionId],
    )
    expect(Number(rest!.n)).toBe(0)
  })

  it('verifies its inventory without depending on the database collation', () => {
    /*
     * REGRESSION, and one only a real PostgreSQL found.
     *
     * The migrations that restate `app.organization_purge_tables()` assert
     * their own result. Three of them did it by sorting the array and
     * comparing it with a literal: `array_agg(t order by t)` against a list
     * written out by hand.
     *
     * `order by` uses the database's collation. PGlite sorts like C, where
     * `_` (0x5F) precedes `s`, so `optional_product_taxes` comes before
     * `optional_products`. Real PostgreSQL running `en_US.UTF-8` ignores the
     * underscore at the primary level and puts `optional_products` first. The
     * two arrays held the same names in a different order, so the comparison
     * failed while the "Added" and "Missing" lists it printed were both
     * empty -- and `supabase db push` would have stopped halfway through a
     * staging apply on migration 248 of 253.
     *
     * The assertion is membership in both directions now. This test refuses
     * the sorted-array form coming back, because the suite that caught it
     * needs Docker and is not what somebody runs before pushing.
     */
    const offenders: string[] = []
    for (const file of migrationFiles()) {
      const sql = readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
      // Only the migrations that restate the inventory and check it against a
      // literal. `v_expected` is that literal; the sort is what broke.
      if (!sql.includes('organization_purge_tables') || !sql.includes('v_expected')) continue
      const flattened = sql.replace(/\s+/g, ' ').toLowerCase()
      // Plain string matching on purpose. A regex literal here behaved
      // differently under the test transformer than under node, which is a
      // poor property for a guard whose whole job is to be believed.
      if (
        flattened.includes('array_agg(t order by t)') &&
        !flattened.includes('array_agg(t order by t collate')
      ) {
        offenders.push(file)
      }
    }
    expect(
      offenders,
      'a purge-inventory assertion that sorts without naming a collation will pass on PGlite and fail on PostgreSQL',
    ).toEqual([])
  })

  it('deletes every child before the parent that would refuse the delete', async () => {
    /*
     * The ordering the list exists for, asserted against the catalog rather
     * than against somebody's memory of it.
     *
     * A matching LENGTH proves nothing on its own -- a table dropped and
     * another added keeps the count -- and the identity check above proves
     * only that the right tables are named, not that they are named in an
     * order that works. What breaks a purge is a foreign key that refuses:
     * `on delete restrict` and `no action`. A cascading key cleans up after
     * itself whatever the order, so only the refusing ones are checked here,
     * and those are exactly the ones a wrong order turns into a half-purged
     * agency.
     */
    const keys = await db.sql<{ child: string; parent: string }>(`
      select cc.relname as child, pc.relname as parent
        from pg_constraint c
        join pg_class cc on cc.oid = c.conrelid
        join pg_class pc on pc.oid = c.confrelid
        join pg_namespace cn on cn.oid = cc.relnamespace
        join pg_namespace pn on pn.oid = pc.relnamespace
       where c.contype = 'f'
         and c.confdeltype in ('a', 'r')
         and cn.nspname = 'public' and pn.nspname = 'public'
         and cc.relname <> pc.relname
    `)

    const position = new Map(purgeTables.map((table, index) => [table, index]))
    const wrong = keys.filter(({ child, parent }) => {
      const childAt = position.get(child)
      const parentAt = position.get(parent)
      return childAt !== undefined && parentAt !== undefined && childAt > parentAt
    })

    expect(
      wrong.map(({ child, parent }) => `${child} is purged after ${parent}, which refuses it`),
    ).toEqual([])
  })

  it('actually had a row in every table it claims to have emptied', () => {
    // Guards the guard: a table that was never seeded would pass the test above
    // for the wrong reason. The counts are what the purge really deleted.
    for (const table of purgeTables) {
      if (
        table === 'customer_eligibility_commitment_approvals' ||
        table === 'customer_eligibility_events' ||
        table === 'customer_identity_decisions'
      ) {
        // E5 classification is in the purge order, but non-empty records remain
        // fail-closed until legal-retention/hold clearance can be established.
        expect(counts[table] ?? 0, `${table} is empty in this no-E5 fixture`).toBe(0)
        continue
      }
      expect(
        counts[table],
        `${table} had nothing in it, so its emptiness proves nothing`,
      ).toBeGreaterThan(0)
    }
  })

  it('does not grant ordinary API roles DELETE on classified E5 audit tables', async () => {
    const rows = await db.sql<{ table_name: string; can_delete: boolean }>(
      `select t.table_name,
              has_table_privilege('anon', 'public.' || t.table_name, 'DELETE') as can_delete
         from unnest(array[
           'customer_eligibility_commitment_approvals',
           'customer_eligibility_events',
           'customer_identity_decisions'
         ]) as t(table_name)
       union all
       select t.table_name,
              has_table_privilege('authenticated', 'public.' || t.table_name, 'DELETE') as can_delete
         from unnest(array[
           'customer_eligibility_commitment_approvals',
           'customer_eligibility_events',
           'customer_identity_decisions'
         ]) as t(table_name)`,
    )
    expect(rows).toHaveLength(6)
    expect(rows.every((row) => row.can_delete === false)).toBe(true)
  })

  it('removes the gps provider credential from the vault, not just the row that points at it', async () => {
    const present = async (id: string) =>
      (await db.sql(`select 1 from vault.secrets where id = $1`, [id])).length === 1
    // This agency's secret went, and another agency's is still there.
    expect(await present(secretIdOfA)).toBe(false)
    expect(await present(secretIdOfB)).toBe(true)
    expect(counts['vault.secrets']).toBe(1)
  })

  it('leaves the organization row in place', async () => {
    const row = await one<{ id: string; closed_at: Date | null; purge_started_at: Date | null }>(
      `select id, closed_at, purge_started_at from public.organizations where id = $1`,
      [a.organizationId],
    )
    expect(row.id).toBe(a.organizationId)
    expect(row.closed_at).not.toBeNull()
    expect(row.purge_started_at).not.toBeNull()
    expect(await one(`select app.closure_state_of($1)::text as s`, [a.organizationId])).toEqual({
      s: 'closed',
    })
  })

  it('keeps billing_customers, billing_subscriptions, billing_events', async () => {
    const customers = await rowsLeft('billing_customers', a.organizationId)
    expect(customers).toBeGreaterThan(0)
    for (const table of ['billing_checkout_sessions', 'billing_subscriptions', 'billing_events']) {
      expect(retainedTables).toContain(table)
    }
    expect(retainedTables).toContain('billing_customers')
  })

  it('clears the descriptive fields but keeps the legal name', async () => {
    const row = await one<Record<string, unknown>>(
      `select * from public.organizations where id = $1`,
      [a.organizationId],
    )
    expect(row.legal_name).toBe('Alpha Rentals SARL')
    expect(row.name).not.toBe(a.name)
    expect(String(row.name)).toMatch(/closed/i)
    for (const column of [
      'tax_identifier',
      'email',
      'phone',
      'website',
      'address_line1',
      'address_line2',
      'city',
      'region',
      'postal_code',
      'country_code',
      'logo_path',
    ]) {
      expect(row[column], column).toBeNull()
    }
    // The closure record survives, so the row reads as what it is.
    expect(row.closure_requested_at).not.toBeNull()
    expect(row.closure_purge_after).not.toBeNull()
  })

  it('falls back to the display name when there is no legal name', async () => {
    const plain = await newAgency('Plain Rentals', null)
    await requested(plain.organizationId, true)
    await claim(plain.organizationId)
    await db.sql(`select app.organization_purge_data($1)`, [plain.organizationId])
    const row = await one<{ legal_name: string }>(
      `select legal_name from public.organizations where id = $1`,
      [plain.organizationId],
    )
    expect(row.legal_name).toBe(plain.name)
  })

  it('does not touch another agency', async () => {
    for (const table of purgeTables) {
      if (
        table === 'customer_eligibility_commitment_approvals' ||
        table === 'customer_eligibility_events' ||
        table === 'customer_identity_decisions'
      ) {
        expect(await rowsLeft(table, b.organizationId), table).toBe(0)
        continue
      }
      expect(await rowsLeft(table, b.organizationId), table).toBeGreaterThan(0)
    }
    const row = await one<{
      name: string
      legal_name: string
      email: string
      closed_at: Date | null
    }>(`select name, legal_name, email, closed_at from public.organizations where id = $1`, [
      b.organizationId,
    ])
    expect(row).toMatchObject({
      name: b.name,
      legal_name: 'Bravo Rentals SARL',
      email: SECRET_EMAIL,
    })
    expect(row.closed_at).toBeNull()
    const [objects] = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.account_closure_objects where organization_id = $1`,
      [b.organizationId],
    )
    expect(Number(objects!.n)).toBe(0)
  })

  it('returns counts, and writes them to the evidence record', async () => {
    expect(counts.customers).toBe(1)
    // Two cars: the one that was hired, and the one that was sold.
    expect(counts.vehicles).toBe(2)
    expect(counts.vehicle_disposals).toBe(1)
    expect(counts.expenses).toBe(2)
    for (const value of Object.values(counts)) expect(Number.isInteger(value)).toBe(true)

    const event = await one<{
      organization_id: string
      organization_name: string
      requested_by: string | null
      requested_at: Date
      purged_at: Date | null
      table_counts: Record<string, number>
    }>(`select * from public.account_closure_events where organization_id = $1`, [a.organizationId])

    expect(event.organization_name).toBe('Alpha Rentals SARL')
    expect(event.requested_by).toBe(a.owner)
    expect(event.purged_at).not.toBeNull()
    expect(event.table_counts).toEqual(counts)
  })

  it('records counts and never content', async () => {
    const [row] = await db.sql<{ doc: string }>(
      `select e::text as doc from public.account_closure_events e where organization_id = $1`,
      [a.organizationId],
    )
    for (const secret of [
      SECRET_NAME,
      'Zephyrine',
      'Quillfeather',
      SECRET_EMAIL,
      'AB-123-CD',
      'P-SECRET-1',
      'FR123456789',
      'Rue Privee',
      'provider-token-secret',
    ]) {
      expect(row!.doc).not.toContain(secret)
    }
  })

  it('will not purge the same agency twice', async () => {
    await db.expectRejection(
      () => db.sql(`select app.organization_purge_data($1)`, [a.organizationId]),
      /purging|not been claimed/i,
    )
    const events = await db.sql(
      `select 1 from public.account_closure_events where organization_id = $1`,
      [a.organizationId],
    )
    expect(events.length).toBe(1)
  })

  it('refuses a restore once the purge has claimed the agency', async () => {
    await db.asUser(a.owner, (s) =>
      s.expectRejection(
        () => s.sql(`select public.organization_restore($1)`, [a.organizationId]),
        /purge of this agency has started|only an owner or an administrator/i,
      ),
    )
  })
})
