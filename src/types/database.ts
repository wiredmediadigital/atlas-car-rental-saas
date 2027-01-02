/**
 * TypeScript contract for the Supabase schema.
 *
 * Hand-authored to mirror `supabase/migrations/*.sql` exactly. Once you have the
 * Supabase CLI linked to the project you can regenerate it instead:
 *
 *     supabase gen types typescript --linked > src/types/database.ts
 *
 * Type mapping notes:
 *   - `bigint` (all `*_minor` columns) arrives as a JSON number. See
 *     `src/lib/money/money.ts` for why that is exact for our value range.
 *   - `timestamptz` arrives as an ISO 8601 string.
 *   - `date` arrives as `YYYY-MM-DD` with no zone — read it with
 *     `parseIsoDate(value, agencyTimeZone)`, never `new Date(value)`.
 *   - Generated columns (`display_name`, `balance_due_minor`, `payment_status`)
 *     appear in Row but never in Insert or Update.
 */

export type Json = string | number | boolean | null | { [key: string]: Json } | Json[]

/**
 * How an agency describes a protection package it sells.
 *
 * A waiver is the agency waiving its own recovery right and is not insurance.
 * This records what the agency says it sells; Pevvy is never the insurer or
 * the waiver provider.
 */
export type ProtectionClassification =
  | 'damage_waiver'
  | 'theft_waiver'
  | 'liability_cover'
  | 'roadside_assistance'
  | 'personal_accident'
  | 'other'

/** What is on file about protection for a rental. See RentalRow. */
export type ProtectionDecision = 'accepted' | 'declined' | 'not_applicable' | 'not_recorded'

export type OptionalProductListRow = {
  id: string
  organization_id: string
  name: string
  description: string | null
  charge_kind: RentalChargeKind
  lifecycle_class: string
  unit_price_minor: number
  currency: string
  pricing_basis: string
  archived_at: string | null
  tax_ids: string[]
  tax_version_ids: string[]
  tax_names: string[]
  tax_rates_ppm: number[]
  /**
   * Protection configuration. Every field is null until an agency sets it: no
   * coverage, excess or wording is defaulted or generated for anybody.
   */
  package_group: string | null
  protection_classification: ProtectionClassification | null
  customer_excess_minor: number | null
  coverage_conditions: string | null
  coverage_exclusions: string | null
  display_order: number | null
  offered_at_checkout: boolean | null
  /** Empty means the product applies to every vehicle in the agency. */
  vehicle_ids: string[]
}

/** E-1. The only method two gauge readings can substantiate without a tank capacity. */
export type FuelChargeMethod = 'not_configured' | 'per_percentage_point'
/** What counts as returning the vehicle fuelled. */
export type FuelReturnRule = 'full_to_full' | 'same_as_pickup'
export type LateReturnChargeMethod = 'not_configured' | 'hourly' | 'daily' | 'hourly_then_daily'
/** E-4 has no rate and never will: a repair cost is a fact about one vehicle. */
export type DamageChargeMethod = 'not_configured' | 'assessed'

/** Where a proposed charge came from. */
export type ProposedChargeSource =
  'fuel_shortfall' | 'fuel_service_fee' | 'late_return' | 'damage_assessment'
export type ProposedChargeStatus = 'proposed' | 'confirmed' | 'waived'

/**
 * A charge the agreed policy calculated and nobody has agreed to yet.
 *
 * It is not money. Nothing here reaches a rental total, an invoice or a
 * balance until it is confirmed, which posts it through the ordinary taxed
 * line-item path and records the line it became.
 */
export type RentalProposedChargeRow = {
  id: string
  organization_id: string
  rental_id: string
  source: ProposedChargeSource
  kind: RentalChargeKind
  status: ProposedChargeStatus
  description: string
  /** numeric, so the driver hands it back as a string. */
  quantity: string
  unit_amount_minor: number
  proposed_amount_minor: number
  currency: string
  is_taxable: boolean
  /** The measurements it was computed from, so the desk can see why. */
  basis: Json
  incident_id: string | null
  proposed_at: string
  proposed_by: string | null
  decided_at: string | null
  decided_by: string | null
  /** Required for a waiver, and for any amount that differs from the proposal. */
  decision_reason: string | null
  posted_amount_minor: number | null
  line_item_id: string | null
  created_at: string
  updated_at: string
}

/** One tax component, as the review reports it. */
export type ChargeReviewTax = {
  display_name: string
  /** Parts per million. 20% is 200000. */
  rate_ppm: number
  tax_minor: number
}

/**
 * A damage assessment, which is a record in its own right.
 *
 * The assessed figure is kept whole and the split is recorded beside it, so an
 * assessment survives its commercial outcome. `customer_liable_minor` of zero
 * — full cover, nothing owed — is ordinary, and `proposed_charge_id` is then
 * null because no charge was raised. Nothing here touches a deposit.
 */
export type RentalDamageAssessmentRow = {
  id: string
  organization_id: string
  rental_id: string
  incident_id: string
  assessed_amount_minor: number
  currency: string
  protection_decision: string | null
  excess_caps_liability: boolean
  excess_minor: number | null
  customer_liable_minor: number
  covered_by_protection_minor: number
  capped_at_excess: boolean
  assessment_notes: string
  assessed_by: string | null
  assessed_at: string
  /** Null where the damage was covered in full and no charge was raised. */
  proposed_charge_id: string | null
  created_at: string
  updated_at: string
}

/** One assessment as the rental screen reads it, with the names resolved. */
export type RentalDamageAssessmentSummary = {
  id: string
  incident_id: string
  incident_reference: string
  /** What the incident said happened, shown beside the reference. */
  incident_description: string
  assessed_amount_minor: number
  customer_liable_minor: number
  covered_by_protection_minor: number
  excess_minor: number | null
  capped_at_excess: boolean
  protection_decision: string | null
  assessment_notes: string
  assessed_at: string
  assessed_by_name: string | null
  proposed_charge_id: string | null
  /**
   * The status of the charge this assessment raised — 'proposed', 'confirmed'
   * or 'waived'. Null where the assessment raised no charge at all, which is
   * an outcome and not a missing value.
   */
  proposed_charge_status: string | null
  currency: string
}

/**
 * One row of the return review.
 *
 * `proposal` rows are what the agreed policy calculated and somebody has or
 * has not decided. `posted` rows are charges already on the contract — the
 * distance the engine priced by itself, and anything else charged since the
 * vehicle came back. A posted row carries no decision and offers none: it has
 * already happened.
 */
export type RentalChargeReviewRow = {
  entry_id: string
  entry_kind: 'proposal' | 'posted'
  proposal_id: string | null
  line_item_id: string | null
  source: ProposedChargeSource | 'distance' | 'other'
  kind: RentalChargeKind
  status: ProposedChargeStatus | 'posted'
  description: string
  /** numeric, so the driver hands it back as a string. */
  quantity: string
  unit_amount_minor: number
  /** What is proposed, or what was posted. */
  amount_minor: number
  tax_minor: number
  total_minor: number
  currency: string
  is_taxable: boolean
  /** The measurements behind the figure. */
  basis: Json
  taxes: ChargeReviewTax[]
  incident_id: string | null
  /** Proposed at, or posted at. */
  occurred_at: string
  decided_at: string | null
  decided_by_name: string | null
  decision_reason: string | null
  /** Confirmed at an amount other than the one the policy calculated. */
  is_adjusted: boolean
  /** Posted by the engine without anybody deciding it. */
  is_automatic: boolean
}

/** F-9. How a vehicle left the fleet. */
export type VehicleDisposalMethod =
  'sold' | 'written_off' | 'returned_to_lessor' | 'scrapped' | 'other'

/**
 * A record of a vehicle leaving the fleet.
 *
 * It is a record of fact and NOT an accounting entry. There is no book value
 * here, no depreciation and no gain or loss, and recording one posts nothing
 * to any ledger — see `20270201100000`.
 */
/**
 * An agency's own commercial vehicle class.
 *
 * Separate from a vehicle's attributes — body type, fuel, transmission, seats,
 * drivetrain — which describe what the vehicle is rather than what it is sold
 * as. It carries no pricing of any kind: vehicle-level pricing is
 * authoritative, and category-level templates are a later, separate feature.
 */
/**
 * RD-2. What a vehicle would require as a deposit today, and which level of
 * the policy hierarchy decided it.
 *
 * A named row type rather than an inline object because the function returns
 * a SET, and supabase/tests/database-function-contract.test.ts brace-matches
 * an inline `Returns: { ... }` and drops a trailing `[]` -- so an inline
 * literal can never be declared as set-returning.
 */
export type DepositPolicyResolutionRow = {
  amount_minor: number
  source: 'vehicle' | 'category' | 'agency' | 'none' | 'legacy'
}

/**
 * RD-UAT-005-01. The two answers the vehicle editor needs from the deposit
 * hierarchy: what applies now, and what would apply without this vehicle's
 * own override.
 *
 * A named row type for the same reason `DepositPolicyResolutionRow` is one:
 * the function returns a SET, and an inline `Returns: { ... }` cannot be
 * declared set-returning without the contract test dropping the `[]`.
 */
export type VehicleDepositPolicyRow = {
  effective_minor: number
  effective_source: DepositPolicyResolutionRow['source']
  fallback_minor: number
  fallback_source: DepositPolicyResolutionRow['source']
}

export type VehicleCategoryRow = {
  id: string
  organization_id: string
  name: string
  code: string | null
  /**
   * RD-2. The category's security deposit policy, in minor units.
   * `null` inherits the agency default; `0` explicitly requires no deposit.
   * The two are deliberately different and must never be coalesced together.
   */
  deposit_minor: number | null
  description: string | null
  image_path: string | null
  display_order: number
  /** Archived rather than deleted; a class the fleet has carried is history. */
  archived_at: string | null
  archived_by: string | null
  created_at: string
  created_by: string | null
  updated_at: string
}

/** One category as the management screen reads it, with its vehicle counts. */
export type VehicleCategoryListRow = {
  id: string
  name: string
  code: string | null
  description: string | null
  image_path: string | null
  display_order: number
  archived_at: string | null
  /** Every vehicle ever assigned, archived ones included. */
  vehicle_count: number
  /** Those still on the books. */
  active_vehicle_count: number
  /**
   * RD-2. This category's own deposit policy. `null` means it inherits and
   * `0` means it explicitly requires none; a reader tells those apart by
   * comparing with `effective_deposit_minor`.
   */
  deposit_minor: number | null
  /** What a vehicle in this category would require today, precedence applied. */
  effective_deposit_minor: number
}

/**
 * How the fleet divides across categories, including an Uncategorized row —
 * which a join from the category table could never produce, and which is the
 * number an agency partway through classifying its fleet most wants.
 */
export type FleetCompositionRow = {
  category_id: string | null
  category_name: string
  display_order: number
  vehicle_count: number
  available_count: number
  rented_count: number
  archived_count: number
}

export type VehicleDisposalRow = {
  id: string
  organization_id: string
  vehicle_id: string
  method: VehicleDisposalMethod
  disposed_on: string
  /** Null means nobody recorded what it fetched, which is not the same as nothing. */
  proceeds_minor: number | null
  proceeds_currency: string | null
  counterparty: string | null
  reference: string | null
  notes: string | null
  recorded_by: string | null
  recorded_at: string
  reversed_at: string | null
  reversed_by: string | null
  reversal_reason: string | null
  created_at: string
  updated_at: string
}

/** One retired vehicle, as the disposal report reports it. */
export type ReportVehicleDisposalRow = {
  disposal_id: string
  vehicle_id: string
  registration_plate: string
  make: string
  model: string
  model_year: number | null
  method: VehicleDisposalMethod
  disposed_on: string
  acquired_on: string | null
  days_held: number | null
  proceeds_minor: number | null
  proceeds_currency: string | null
  acquisition_price_minor: number | null
  acquisition_currency: string | null
  /**
   * Proceeds less what it cost to acquire, and nothing more than that. Not a
   * gain, not a loss, no depreciation applied. Null unless both figures are
   * known and in one currency.
   */
  proceeds_less_acquisition_minor: number | null
  counterparty: string | null
  reference: string | null
  recorded_at: string
  recorded_by_name: string | null
}

/**
 * F-6 and F-7. What kept a vehicle off the road, and how much of the time it
 * could actually have earned.
 *
 * `numeric` day counts arrive as strings from PostgREST, as they do everywhere
 * else in this file.
 */
/**
 * One rental category's share of the fleet, over a window.
 *
 * Every figure is a sum of the per-vehicle reports' figures for the same
 * window, so a category total reconciles with `ReportFleetRow` and
 * `ReportFleetAvailabilityRow` by construction. Utilisation is weighted by
 * vehicle-days rather than averaged across vehicles.
 *
 * `category_id` is null for the Uncategorized row, which is always present
 * when the agency has unclassified vehicles -- dropping it would make the
 * category totals disagree with the fleet totals.
 */
export type ReportFleetByCategoryRow = {
  category_id: string | null
  category_name: string | null
  category_code: string | null
  category_display_order: number | null
  vehicles: number
  currency: string
  currency_conflict: boolean
  rental_revenue_minor: number
  vehicle_expense_minor: number
  rental_expense_minor: number
  direct_expense_minor: number
  operating_contribution_minor: number
  financing_cash_minor: number
  financing_cost_minor: number
  financing_cost_complete: boolean
  after_financing_minor: number
  outstanding_minor: number
  hires_started: number
  hires_completed: number
  distance_units: number
  in_service_days: number
  rented_days: number
  maintenance_days: number
  available_days: number
  /** NULL when the class was never in service during the window. */
  calendar_utilisation_bps: number | null
  available_utilisation_bps: number | null
  maintenance_jobs: number
  maintenance_cost_minor: number
}

export type ReportFleetAvailabilityRow = {
  vehicle_id: string
  registration_plate: string
  make: string
  model: string
  archived_at: string | null
  acquired_on: string | null
  /** What the vehicle cost to buy. A lifetime figure, never a period one. */
  acquisition_price_minor: number | null
  acquisition_currency: string | null
  in_service_days: number
  rented_days: number
  maintenance_days: number
  available_days: number
  calendar_utilisation_bps: number | null
  available_utilisation_bps: number | null
  maintenance_jobs: number
  maintenance_cost_minor: number
  /** What was expected to be spent. Never added to a cost. */
  maintenance_estimate_minor: number
  currency: string
}

/**
 * P-9. One failure an agency could not have caused, counted by the hour.
 *
 * Never a payload and never a person: the surface is a fixed code the product
 * chooses and the message is capped and single-line by the database.
 */
export type OperationalEventRow = {
  id: string
  organization_id: string
  occurred_hour: string
  surface: string
  code: string
  message: string | null
  occurrences: number
  first_seen_at: string
  last_seen_at: string
}

/**
 * The last value of a setting the product removed. Read-only, and text by
 * construction: it is a record of something retired, not configuration.
 */
export type RetiredSettingAuditRow = {
  id: string
  organization_id: string
  setting_key: string
  retired_value: string | null
  retired_in_migration: string
  retired_at: string
  note: string | null
}

/** P-7. One table of an agency's data, and whether it is in the export. */
export type OrganizationExportManifestRow = {
  table_name: string
  disposition: 'exported' | 'retained'
  row_count: number
}

/**
 * P-8. One entry of an agency's audit trail.
 *
 * `category` is a plain string on the wire: the server decides what
 * categories exist, and adding one there must not need a client release
 * before it can be read.
 */
export type OrganizationAuditEntryRow = {
  occurred_at: string
  category: string
  summary: string
  actor_name: string | null
  reason: string | null
  detail: Json
}

/** P-9. What has been failing in one agency, by surface and code. */
export type OrganizationOperationalSummaryRow = {
  surface: string
  code: string
  occurrences: number
  hours_affected: number
  first_seen_at: string
  last_seen_at: string
  message: string | null
}

export type OrgRole = 'owner' | 'admin' | 'manager' | 'staff'
export type MemberStatus = 'active' | 'suspended'
/**
 * Every state a vehicle can be *shown* in. Only the operational subset is
 * stored — see VehicleOperationalStatus.
 */
export type VehicleStatus = 'available' | 'rented' | 'reserved' | 'maintenance' | 'unavailable'

/**
 * What an agency actually decides about a vehicle, and all `vehicles.status` may
 * hold (enforced by the vehicles_status_is_operational check constraint).
 * 'rented' and 'reserved' are derived from contracts, never written.
 */
export type VehicleOperationalStatus = 'available' | 'maintenance' | 'unavailable'

export const VEHICLE_OPERATIONAL_STATUSES: readonly VehicleOperationalStatus[] = [
  'available',
  'maintenance',
  'unavailable',
]
export type FuelType =
  'petrol' | 'diesel' | 'hybrid' | 'plug_in_hybrid' | 'electric' | 'lpg' | 'cng' | 'other'
export type TransmissionType = 'manual' | 'automatic'

/**
 * The structured body shape of a vehicle: `public.body_type`.
 *
 * NOT `vehicles.category`, which is free text an agency uses for its own
 * commercial class ("Economy", "Premium") and which this never replaces,
 * populates or is populated from. The two columns answer different questions
 * and are kept apart on purpose.
 */
export type BodyType =
  'hatchback' | 'saloon' | 'estate' | 'suv' | 'coupe' | 'convertible' | 'mpv' | 'van' | 'pickup'

/** Which wheels are driven: `public.drivetrain`. */
export type Drivetrain = 'fwd' | 'rwd' | 'awd' | '4wd'

/**
 * One feature fitted to a vehicle: `public.vehicle_equipment`.
 *
 * NOT A CHARGEABLE PRODUCT. Equipment is installed on the car and travels with
 * it; the things an agency hires out separately -- a portable satnav, a child
 * seat -- are optional products with prices and live in their own tables.
 * Labels, grouping and glyphs are in `src/features/vehicles/equipment.ts`.
 */
export type VehicleEquipment =
  | 'air_conditioning'
  | 'climate_control'
  | 'heated_seats'
  | 'keyless_entry'
  | 'push_button_start'
  | 'sunroof'
  | 'bluetooth'
  | 'apple_carplay'
  | 'android_auto'
  | 'usb_charging'
  | 'built_in_navigation'
  | 'cruise_control'
  | 'adaptive_cruise_control'
  | 'reversing_camera'
  | 'parking_sensors'
  | 'blind_spot_monitoring'
  | 'lane_departure_warning'
export type CustomerType = 'individual' | 'company'
export type IdentityDocumentType = 'national_id' | 'passport' | 'residence_permit' | 'other'

/** What a customer can present. Driving licences share the table with identity documents. */
export type CustomerDocumentType =
  'national_id' | 'passport' | 'residence_permit' | 'driver_license' | 'other'

export const CUSTOMER_DOCUMENT_TYPES: readonly CustomerDocumentType[] = [
  'national_id',
  'passport',
  'residence_permit',
  'driver_license',
  'other',
]
export type RentalStatus = 'draft' | 'reserved' | 'active' | 'completed' | 'cancelled'
export type IncidentType = 'breakdown' | 'accident' | 'vehicle_damage' | 'theft' | 'other'
export type IncidentStatus = 'open' | 'in_progress' | 'resolved'
export type IncidentResponsibility = 'customer' | 'agency' | 'third_party' | 'undetermined'
export type IncidentAttachmentKind = 'photo' | 'document'

/** public.booking_lead_status: see 20261113100200. */
export type BookingLeadStatus = 'new' | 'contacted' | 'converted' | 'declined' | 'lapsed'
export type RentalPaymentStatus = 'unpaid' | 'partially_paid' | 'paid' | 'overpaid'
export type RentalDriverRole = 'primary' | 'additional'
export type PaymentDirection = 'inbound' | 'outbound'
export type PaymentMethod = 'cash' | 'card' | 'bank_transfer' | 'cheque' | 'online' | 'other'

export type GpsProvider = 'wialon'
export type GpsConnectionStatus =
  | 'never_connected'
  | 'healthy'
  | 'auth_error'
  | 'unreachable'
  | 'rate_limited'
  | 'provider_error'
  | 'disabled'
export type GpsUnitAvailability = 'present' | 'missing' | 'archived'
export type GpsMovementState = 'moving' | 'stopped'
export type GpsAssignmentRole = 'primary' | 'secondary'
export type GpsSyncOutcome =
  | 'success'
  | 'partial'
  | 'auth_error'
  | 'unreachable'
  | 'rate_limited'
  | 'provider_error'
  | 'aborted'
/** Derived from position age against the agency's own thresholds. */
export type GpsPositionFreshness = 'fresh' | 'stale' | 'very_stale' | 'unknown' | 'future'
/** Whether OUR synchronisation works — not whether the device is online. */
export type GpsSyncHealth =
  | 'healthy'
  | 'never_synced'
  | 'auth_error'
  | 'unreachable'
  | 'rate_limited'
  | 'provider_error'
  | 'disabled'
/** Telemetry a device is KNOWN to report. Absence means unknown, not absent. */
export type GpsCapability =
  | 'position'
  | 'speed'
  | 'heading'
  | 'altitude'
  | 'satellites'
  | 'ignition'
  | 'odometer'
  | 'engine_hours'
  | 'connectivity'
  | 'history'

export type VehicleAcquisitionMethod = 'cash' | 'financed' | 'leased' | 'other'
export type LenderKind =
  'bank' | 'finance_company' | 'leasing_company' | 'dealer' | 'private' | 'other'
export type FinancingAgreementType = 'loan' | 'lease' | 'installment_plan' | 'other'
export type FinancingAgreementStatus = 'draft' | 'active' | 'paid_off' | 'closed' | 'cancelled'
/** simple: only the payment and the dates are known. amortizing: the split is. */
export type FinancingMode = 'simple' | 'amortizing'
export type FinancingFrequency = 'weekly' | 'biweekly' | 'monthly' | 'quarterly'
export type FinancingPaymentPurpose = 'installment' | 'extra' | 'payoff' | 'fee'
export type FinancingPaymentStatus = 'recorded' | 'voided'
export type FinancingDocumentKind =
  'agreement' | 'statement' | 'payoff_letter' | 'receipt' | 'other'
export type FinancingChangeKind = 'correction' | 'status' | 'void'
export type FinancingInstallmentState =
  'upcoming' | 'due_today' | 'partially_paid' | 'paid' | 'overdue' | 'closed'
/** A deposit is the customer's money held; only a rental charge is revenue. */
export type PaymentPurpose = 'rental_charge' | 'deposit'
export type ContractStatus = 'issued' | 'signed' | 'superseded' | 'voided'
export type InvoiceKind = 'invoice' | 'credit_note'
export type InvoiceStatus = 'draft' | 'issued' | 'void'
export type RentalConditionPhase = 'pickup' | 'return'
export type RentalAssignmentReason =
  | 'initial'
  | 'pre_checkout_swap'
  | 'active_swap'
  | 'breakdown'
  | 'damage'
  | 'customer_request'
  | 'maintenance'
  | 'availability'
  | 'other'
export type RentalAssignmentState =
  | 'planned'
  | 'reserved'
  | 'in_custody'
  | 'swap_pending'
  | 'released'
  | 'superseded_before_pickup'
  | 'cancelled'
export type RentalChargeKind =
  | 'base_rental'
  | 'additional_driver'
  | 'delivery'
  | 'collection'
  | 'child_seat'
  | 'insurance'
  | 'cleaning'
  | 'late_return'
  | 'fuel'
  | 'damage'
  | 'adjustment'
  | 'discount'
  | 'cancellation_fee'
  | 'distance'
  /** WP9: three charges an agency has to explain weeks after the hire ended. */
  | 'toll'
  | 'traffic_violation'
  | 'administrative_fee'
  | 'other'
export const RENTAL_CHARGE_KINDS: readonly RentalChargeKind[] = [
  'base_rental',
  'additional_driver',
  'delivery',
  'collection',
  'child_seat',
  'insurance',
  'cleaning',
  'late_return',
  'fuel',
  'damage',
  'adjustment',
  'discount',
  'cancellation_fee',
  'distance',
  'other',
]
/** How a hire is priced. `daily` is what every existing vehicle and rental uses. */
export type RentalPricingModel =
  'daily' | 'base_distance' | 'daily_distance' | 'daily_included' | 'base_included'
export type ExpenseAllocation = 'overhead' | 'vehicle' | 'rental'
export type ExpenseStatus = 'recorded' | 'voided'
export type ExpenseSource = 'manual' | 'import' | 'financing'
export type ExpenseDocumentKind = 'receipt' | 'invoice' | 'supporting' | 'other'
export type ExpenseChangeKind = 'correction' | 'void'

/** @deprecated Replaced by organization-scoped expense_categories rows. */
export type ExpenseCategory =
  | 'fuel'
  | 'maintenance'
  | 'repair'
  | 'insurance'
  | 'registration'
  | 'tax'
  | 'fine'
  | 'cleaning'
  | 'tolls'
  | 'parking'
  | 'accessories'
  | 'financing'
  | 'salary'
  | 'rent'
  | 'marketing'
  | 'other'
export type VehicleDocumentType =
  | 'insurance'
  | 'registration'
  | 'technical_inspection'
  | 'road_tax'
  | 'permit'
  | 'purchase_invoice'
  | 'lease_agreement'
  | 'other'

/*
 * Row shapes are declared as type ALIASES, not interfaces, and that is load
 * bearing. Supabase's GenericTable requires Row/Insert/Update to satisfy
 * Record<string, unknown>; TypeScript grants that implicit index signature to
 * object type aliases but never to interfaces. Declaring these as interfaces
 * silently collapses every query result to `never`.
 */
type ProfileRow = {
  id: string
  full_name: string
  email: string | null
  phone: string | null
  avatar_path: string | null
  locale: string
  /** Null for anyone who signed up before acceptance was recorded; never backfilled. */
  terms_accepted_version: string | null
  terms_accepted_at: string | null
  created_at: string
  updated_at: string
}

type OrganizationRow = {
  id: string
  name: string
  slug: string
  legal_name: string | null
  tax_identifier: string | null
  default_currency: string
  time_zone: string
  country_code: string | null
  locale: string
  email: string | null
  phone: string | null
  website: string | null
  address_line1: string | null
  address_line2: string | null
  city: string | null
  region: string | null
  postal_code: string | null
  logo_path: string | null
  /** Operator-set vehicle ceiling; service role only. null = the plan decides. */
  vehicle_limit_override: number | null
  vehicle_limit_override_set_by: string | null
  vehicle_limit_override_set_at: string | null
  /** The public booking page switch. The database refuses it on while the plan lacks the feature. */
  public_booking_enabled: boolean
  /** Closure lifecycle: see 20261108100000_account_closure_state.sql. Written only by definer functions. */
  closure_requested_at: string | null
  closure_requested_by: string | null
  closure_purge_after: string | null
  purge_started_at: string | null
  closed_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

/** Authored in migrations, written by no sync, unreadable by browser roles. */
export type PlanVehicleLimitRow = {
  plan_key: string
  tier: string
  vehicle_limit: number
}

type OrganizationMemberRow = {
  id: string
  organization_id: string
  user_id: string
  role: OrgRole
  status: MemberStatus
  job_title: string | null
  invited_by: string | null
  joined_at: string
  created_at: string
  updated_at: string
}

type OrganizationSettingsRow = {
  organization_id: string
  date_format: string
  time_format: string
  first_day_of_week: number
  distance_unit: string
  volume_unit: string
  default_deposit_minor: number
  rental_reference_prefix: string
  rental_reference_next: number
  rental_reference_include_year: boolean
  compliance_reminder_lead_days: number
  /**
   * Structured rental policy, E-1 to E-4. Every method starts
   * `not_configured` and every rate at zero, so an agency that has set nothing
   * proposes nothing. The free-text clauses below remain the operative
   * contractual wording; these only decide what Pevvy calculates.
   */
  fuel_charge_method: FuelChargeMethod
  fuel_return_rule: FuelReturnRule
  fuel_tolerance_percent: number
  /**
   * Price per percentage point of shortfall. Fuel is recorded as a percentage
   * and no tank capacity exists anywhere in this schema, so a per-litre price
   * could only be derived by inventing one.
   */
  fuel_charge_per_percent_minor: number
  fuel_service_fee_minor: number
  fuel_charge_taxable: boolean
  late_return_charge_method: LateReturnChargeMethod
  late_return_grace_minutes: number
  late_return_hourly_minor: number
  late_return_daily_minor: number
  /** Null means the late-return charge is uncapped. */
  late_return_cap_minor: number | null
  late_return_charge_taxable: boolean
  damage_charge_method: DamageChargeMethod
  /** The protection excess is a ceiling on what the customer owes, never an amount owed. */
  damage_excess_caps_liability: boolean
  damage_requires_evidence: boolean
  damage_charge_taxable: boolean
  /** Agency-authored contract wording. The product ships no legal text. */
  contract_terms: string | null
  fuel_policy: string | null
  mileage_policy: string | null
  late_return_policy: string | null
  damage_policy: string | null
  deposit_policy: string | null
  contract_footer: string | null
  /** Bumped by a trigger whenever any of the wording above changes. */
  terms_version: number
  /** Basis points. 20% is 2000. No jurisdiction is assumed. */
  tax_rate_bps: number
  tax_label: string | null
  /** True when this rental was created through the DR-B2 charge-tax contract. */
  tax_contract_v2: boolean
  /** Tax identities inherited by system-generated lines on this rental. */
  tax_default_ids: string[]
  created_at: string
  updated_at: string
}

type TaxConfigurationRpcRow = {
  tax_id: string
  organization_id: string
  tax_code: string
  display_name: string
  rate_ppm: number
  registration_identifier: string | null
  version: number
  effective_from: string
  effective_to: string | null
  archived_at: string | null
  active_tax_count: number
  legacy_compatible: boolean
  transaction_block_reason: string | null
}

/**
 * One recorded change to a rental's frozen deposit requirement, as
 * `public.rental_deposit_requirement_history` returns it.
 *
 * `adjustment_kind` is narrowed to the two values the table's CHECK constraint
 * permits, which is something a hand-authored contract can say and a generated
 * one cannot: the column is `text` in the catalogue.
 *
 * `reason` is null for a caller below manager. The server decides that, not
 * the client, so the null here is a real possibility rather than a convenience.
 */
type RentalDepositRequirementChangeRow = {
  id: string
  previous_minor: number
  required_minor: number
  adjustment_kind: 'adjust' | 'waive'
  reason: string | null
  actor_id: string
  created_at: string
}

/** One optional product that references a tax, from `public.organization_tax_dependents`. */
type OrganizationTaxDependentRow = {
  optional_product_id: string
  optional_product_name: string
  is_archived: boolean
}

type VehicleRow = {
  id: string
  organization_id: string
  make: string
  model: string
  model_year: number | null
  registration_plate: string
  vin: string | null
  color: string | null
  fuel_type: FuelType | null
  transmission: TransmissionType | null
  seats: number | null
  doors: number | null
  /**
   * The assigned commercial category. Null is Uncategorized, which is a real
   * and supported state rather than a gap to be filled.
   */
  category_id: string | null
  /**
   * RD-2. This vehicle's own security deposit policy, in minor units.
   * `null` inherits the category, then the agency default; `0` explicitly
   * requires no deposit. Never coalesce the two together.
   */
  deposit_minor: number | null
  /**
   * The assigned category's name, maintained by the database as a projection
   * of `category_id` for the readers that still select it — the fleet views
   * and the public booking page. Never written independently: whatever a
   * caller states is resolved to a category record, so the two cannot
   * disagree. Prefer `category_id` in new code.
   */
  category: string | null
  /** Optional ACRISS code, stated by the agency and derived from nothing. */
  acriss_code: string | null
  body_type: BodyType | null
  drivetrain: Drivetrain | null
  /** A count of bags. Null is unrecorded; 0 is a vehicle with no boot. */
  luggage_capacity: number | null
  /**
   * What is fitted to this vehicle. Never null -- the column is NOT NULL with
   * a `'{}'` default -- so an empty array cannot be told apart from "nobody
   * has recorded any", and no screen presents it as a confirmed absence.
   */
  vehicle_equipment: VehicleEquipment[]
  odometer: number
  odometer_updated_at: string | null
  daily_rate_minor: number
  pricing_model: RentalPricingModel
  base_charge_minor: number
  distance_rate_minor: number
  included_distance: number
  currency: string
  status: VehicleOperationalStatus
  insurance_expires_on: string | null
  inspection_expires_on: string | null
  registration_expires_on: string | null
  next_service_on: string | null
  next_service_odometer: number | null
  acquired_on: string | null
  acquisition_price_minor: number | null
  acquisition_currency: string | null
  acquisition_method: VehicleAcquisitionMethod | null
  acquisition_supplier: string | null
  acquisition_notes: string | null
  notes: string | null
  created_by: string | null
  created_at: string
  updated_at: string
  archived_at: string | null
  /** Opt-in to the public booking page; off until an agency chooses. */
  public_booking_enabled: boolean
}

/**
 * A request from an agency's public booking page: see 20261113100200.
 *
 * Every column here is written by the database -- the public write function
 * takes the price from the vehicle and a trigger assigns the reference -- so
 * the only columns a client ever sets are the status and, at conversion, the
 * two pointers.
 */
export type BookingLeadRow = {
  id: string
  organization_id: string
  vehicle_id: string
  /** The short code the renter is told to quote. Random, not sequential. */
  reference: string
  status: BookingLeadStatus
  starts_at: string
  ends_at: string
  full_name: string
  email: string
  phone: string | null
  /**
   * The server-validated telephone identity, as established at the public
   * booking Edge boundary (20270105100000, 20270106150000).
   *
   * Readable by any member, but not writable from the browser: the
   * `booking_leads_phone_identity_write_guard` trigger refuses an INSERT
   * carrying either value, and refuses an UPDATE that changes either of them
   * -- or that changes `phone` once an identity exists -- from any role other
   * than `postgres`/`service_role`. The column grants alone would let
   * `authenticated` write them, so the pair is kept out of Insert and frozen
   * in Update: a type that offered them would describe a write that cannot
   * happen. Null on every lead taken before the boundary existed, and
   * deliberately never backfilled -- no country can be inferred from a bare
   * number.
   */
  phone_country_code: string | null
  phone_e164: string | null
  note: string | null
  /** The price as it was quoted, frozen. The rental is priced fresh at conversion. */
  currency: string
  daily_rate_minor: number
  /**
   * The rest of the quoted pricing shape, defaulted by the database
   * (`pricing_model` to 'daily', the minor amounts and `included_distance` to
   * 0, `distance_unit` to 'km') and constrained together by the
   * `booking_leads_pricing_shape` check.
   */
  pricing_model: RentalPricingModel
  base_charge_minor: number
  distance_rate_minor: number
  included_distance: number
  distance_unit: string
  estimated_distance: number | null
  billable_days: number
  quoted_total_minor: number
  converted_customer_id: string | null
  converted_rental_id: string | null
  created_at: string
  updated_at: string
}

type VehicleDocumentRow = {
  id: string
  organization_id: string
  vehicle_id: string
  document_type: VehicleDocumentType
  document_number: string | null
  issuer: string | null
  issued_on: string | null
  expires_on: string | null
  file_path: string | null
  notes: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

/**
 * One recorded eligibility decision. Append-only: there is no UPDATE or DELETE
 * grant and no policy permitting either, and the state-change trigger refuses
 * the customer UPDATE unless a matching unapplied row exists in the same
 * transaction, so a status change without an audit row cannot happen.
 *
 * `confidential_explanation` is management-only at the database boundary, not
 * merely hidden in the interface.
 */
/**
 * One protection decision transition on a rental.
 *
 * Append-only and written only by the server: the directive forbids a financial
 * correction from rewriting the protection decision, so the current state moves
 * with the ledger while what was decided, by whom and when survives here. No
 * client role holds INSERT, UPDATE or DELETE, so there is no Insert or Update
 * type for it.
 */
type RentalProtectionDecisionEventRow = {
  id: string
  organization_id: string
  rental_id: string
  from_decision: ProtectionDecision
  to_decision: ProtectionDecision
  protection_package_id: string | null
  protection_terms: Json | null
  /** The line that caused it. Null for a staff-recorded decision. */
  line_item_id: string | null
  /**
   * Kept as a bare audit identifier with no foreign key, for the same reason as
   * customer_eligibility_events.actor_id.
   */
  recorded_by: string | null
  recorded_at: string
}

type CustomerEligibilityEventRow = {
  id: string
  organization_id: string
  customer_id: string
  event_kind: 'status_change' | 'reinstatement'
  previous_state: CustomerEligibilityState
  new_state: CustomerEligibilityState
  reason_category:
    'safety' | 'conduct' | 'identity_verification' | 'documentation' | 'incident' | 'other'
  reason: string
  confidential_explanation: string | null
  related_rental_id: string | null
  related_incident_id: string | null
  review_on: string | null
  /**
   * The actor is kept as a bare audit identifier with no foreign key, so that
   * deleting an Auth account later cannot be blocked by, or quietly erase, the
   * record of who made a decision.
   */
  actor_id: string
  created_at: string
  applied_at: string | null
}

/**
 * An explicit human decision that two similar customers are, or are not, the
 * same person. The only table in the schema carrying `force row level
 * security`, because the decision is the evidence: it is written solely by the
 * two security-definer identity RPCs, each of which re-verifies the match
 * before recording anything.
 */
type CustomerIdentityDecisionRow = {
  id: string
  organization_id: string
  customer_id: string
  matched_customer_id: string
  match_kind: 'email' | 'phone'
  /** Constrained to this single value: only a negative finding is recorded. */
  decision: 'different_person'
  reason: string
  decided_by: string
  decided_at: string
}

/**
 * A time-boxed, manager-opened authorization for a historical customer import.
 *
 * It exists because `customer_import_create` is a SECURITY DEFINER function
 * granted to `authenticated`, writing to a table that does not FORCE row level
 * security -- so the insert runs as the table owner and the RLS policy
 * requiring a phone identity never applies to it. Without an authorization an
 * ordinary staff member could create phone-less customers at will, which is
 * exactly the rule the import is allowed to set aside. The session makes that
 * exception deliberate, attributable, scoped and expiring.
 */
type CustomerImportSessionRow = {
  id: string
  organization_id: string
  reason: string
  opened_by: string
  opened_at: string
  expires_at: string
  closed_at: string | null
  imported_count: number
}

type CustomerRow = {
  id: string
  organization_id: string
  customer_type: CustomerType
  first_name: string | null
  last_name: string | null
  company_name: string | null
  /** Generated column. */
  display_name: string
  email: string | null
  phone: string | null
  secondary_phone: string | null
  /**
   * The normalized primary phone identity, and the country it was declared
   * under. They move together or not at all: the check constraint
   * `customers_phone_identity_pair` refuses one without the other, and
   * `app.guard_customer_phone_identity_write()` refuses any write to either
   * from a role other than the service role. Null on every legacy record, and
   * deliberately never backfilled -- nothing in Postgres can infer a country
   * from a bare number, so inventing one would be fabricating identity.
   */
  phone_e164: string | null
  phone_country_code: string | null
  date_of_birth: string | null
  /** Nationality, distinct from the address country. */
  nationality_country_code: string | null
  preferred_locale: string | null
  /**
   * When this customer asked not to receive reminders.
   *
   * Reminders only. An invoice, a receipt and a completion record are what
   * the agency owes them, and a preference that silenced those would make the
   * product a way to bill people without telling them.
   */
  reminders_opted_out_at: string | null
  eligibility_state: CustomerEligibilityState
  /** Generated: digits only, for matching. Never displayed. */
  phone_normalized: string
  /** Generated: lowercased and trimmed. */
  email_normalized: string
  address_line1: string | null
  address_line2: string | null
  city: string | null
  region: string | null
  postal_code: string | null
  country_code: string | null
  notes: string | null
  created_by: string | null
  created_at: string
  updated_at: string
  archived_at: string | null
}

type CustomerEligibilityApprovalRow = {
  id: string
  organization_id: string
  rental_id: string
  customer_id: string
  reason: string
  actor_id: string
  created_at: string
  consumed_at: string | null
}

type VehicleImageRow = {
  id: string
  organization_id: string
  vehicle_id: string
  storage_path: string
  thumbnail_path: string | null
  content_type: 'image/png' | 'image/jpeg' | 'image/webp'
  byte_size: number
  width: number | null
  height: number | null
  is_primary: boolean
  sort_order: number
  caption: string | null
  uploaded_by: string | null
  created_at: string
  updated_at: string
}

/**
 * public.vehicle_fleet — the fleet read model.
 * Vehicle columns plus occupancy derived from contracts. Read-only.
 */
type VehicleFleetRow = {
  vehicle_id: string
  organization_id: string
  make: string
  model: string
  model_year: number | null
  registration_plate: string
  vin: string | null
  color: string | null
  category: string | null
  fuel_type: FuelType | null
  transmission: TransmissionType | null
  seats: number | null
  /**
   * Returned by the view from 20261226100000. The column on `vehicles` is far
   * older; the view simply never projected it, which is why the staff form
   * could not carry the field. Non-optional on purpose -- see
   * `supabase/tests/view-contract.test.ts` for why an optional key here is how
   * a type and a view disagree without the compiler noticing.
   */
  doors: number | null
  /**
   * The four specifications added by 20261227100000, projected by the same
   * migration that created them. Non-optional for the reason `doors` is: a
   * key the type claims and the view does not return opens its form field
   * blank and writes the blank back over a real value on the next save.
   */
  body_type: BodyType | null
  drivetrain: Drivetrain | null
  luggage_capacity: number | null
  vehicle_equipment: VehicleEquipment[]
  odometer: number
  daily_rate_minor: number
  pricing_model: RentalPricingModel
  base_charge_minor: number
  distance_rate_minor: number
  included_distance: number
  currency: string
  insurance_expires_on: string | null
  inspection_expires_on: string | null
  registration_expires_on: string | null
  next_service_on: string | null
  notes: string | null
  created_at: string
  updated_at: string
  archived_at: string | null
  operational_status: VehicleOperationalStatus
  /** Opt-in to the agency public booking page; off until somebody chooses. */
  public_booking_enabled: boolean
  current_rental_id: string | null
  current_rental_reference: string | null
  current_customer_id: string | null
  current_rental_ends_at: string | null
  /**
   * When the open rental recorded its return, or null while the vehicle is
   * still out. A rented vehicle with a value here is back on the lot and
   * waiting for its rental to be completed -- it is still held, and
   * `is_available_now` is still false.
   */
  current_rental_returned_at: string | null
  next_rental_id: string | null
  next_rental_reference: string | null
  next_customer_id: string | null
  next_rental_starts_at: string | null
  effective_status: VehicleStatus
  is_available_now: boolean
  /** The assigned rental category, or null for Uncategorized. */
  category_id: string | null
  category_name: string | null
  category_code: string | null
  category_display_order: number | null
  acriss_code: string | null
  /**
   * RD-UAT-005-03. This vehicle's OWN security deposit override, projected by
   * `public.vehicle_fleet` since 20270222100000.
   *
   * null means it inherits -- its category, then the agency default. 0 is an
   * explicit statement that this vehicle requires no deposit, and the two are
   * not the same. It is NOT the effective requirement: ask
   * `public.vehicle_deposit_policy` for that.
   *
   * The column existed on `public.vehicles` for six days before the view
   * returned it, and in that window the edit form read `undefined`, opened
   * the box empty, and saved the emptiness back over whatever was configured.
   */
  deposit_minor: number | null
  acquisition_method: VehicleAcquisitionMethod | null
  acquired_on: string | null
  acquisition_price_minor: number | null
  acquisition_currency: string | null
  acquisition_supplier: string | null
  acquisition_notes: string | null
  maintenance_id?: string | null
  maintenance_reference?: string | null
  maintenance_title?: string | null
  maintenance_scheduled_start?: string | null
  maintenance_expected_completion?: string | null
  maintenance_actual_start?: string | null
  maintenance_overdue?: boolean | null
  upcoming_maintenance_id?: string | null
  upcoming_maintenance_reference?: string | null
  upcoming_maintenance_start?: string | null
  upcoming_maintenance_expected_completion?: string | null
  /* Restriction context, appended by the acceptance remediation. */
  off_road_reason?: string | null
  off_road_at?: string | null
  legacy_maintenance_restriction?: boolean | null
  off_road_restriction?: boolean | null
  open_maintenance_count?: number | null
}

export type VehicleLimitStatusRow = {
  vehicle_limit: number | null
  vehicle_count: number
  tier: string | null
}

export type FleetStatusCountsRow = {
  total: number
  available: number
  rented: number
  reserved: number
  maintenance: number
  unavailable: number
  archived: number
}

export type VehicleUsageRow = {
  rentals_count: number
  expenses_count: number
  financing_count: number
  documents_count: number
  images_count: number
  can_delete: boolean
}

type CustomerDocumentRow = {
  id: string
  organization_id: string
  customer_id: string
  document_type: CustomerDocumentType
  /**
   * Stored as presented. Since 20270218100000 `authenticated` holds NO SELECT
   * on this column: it is revealed through `customer_document_reveal`, which
   * records who asked. It stays on the row type because INSERT and UPDATE
   * still write it; `CustomerDocument` is the read shape and omits it.
   */
  document_number: string
  /** Generated: uppercase alphanumerics only. Used for duplicate detection. */
  document_number_normalized: string
  /** Generated: the last four characters, which is what a list shows. */
  document_number_masked: string
  issuing_country: string | null
  issued_on: string | null
  expires_on: string | null
  license_classes: string[] | null
  notes: string | null
  file_path: string | null
  file_name: string | null
  file_mime_type: string | null
  file_size_bytes: number | null
  uploaded_by: string | null
  uploaded_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

/**
 * public.customer_directory — the customer list read model.
 * Carries validity and rental context, and deliberately no document numbers.
 */
type CustomerDirectoryRow = {
  customer_id: string
  organization_id: string
  customer_type: CustomerType
  display_name: string
  first_name: string | null
  last_name: string | null
  company_name: string | null
  email: string | null
  phone: string | null
  secondary_phone: string | null
  date_of_birth: string | null
  nationality_country_code: string | null
  country_code: string | null
  city: string | null
  region: string | null
  postal_code: string | null
  address_line1: string | null
  address_line2: string | null
  preferred_locale: string | null
  notes: string | null
  eligibility_state?: CustomerEligibilityState
  created_at: string
  updated_at: string
  archived_at: string | null
  identity_document_count: number
  document_count: number
  identity_expires_on: string | null
  driver_license_id: string | null
  driver_license_country: string | null
  driver_license_issued_on: string | null
  driver_license_expires_on: string | null
  driver_license_classes: string[] | null
  has_driver_license: boolean
  rental_count: number
  first_rental_at: string | null
  last_rental_ends_at: string | null
  active_rental_id: string | null
  active_rental_reference: string | null
  active_rental_ends_at: string | null
  upcoming_rental_id: string | null
  upcoming_rental_reference: string | null
  upcoming_rental_starts_at: string | null
  outstanding_currency_count: number
  /** Null unless exactly one currency is involved — never a mixed-currency total. */
  outstanding_minor: number | null
  outstanding_currency: string | null
}

export type CustomerRentalSummaryRow = {
  /** Every rental, draft quotations included. */
  rental_count: number
  completed_count: number
  cancelled_count: number
  /** Rentals that are still quotations, and therefore not obligations. */
  draft_count: number
  /** `rental_count` less `draft_count`. What the Overview tab calls contracts. */
  contract_count: number
  first_rental_at: string | null
  last_rental_ends_at: string | null
  active_rental_id: string | null
  upcoming_rental_id: string | null
}

export type CustomerFinancialSummaryRow = {
  currency: string
  /** Every booking in this currency, cancelled ones included — this is history. */
  rental_count: number
  /** Cancelled bookings are not charges, so they are not counted here. */
  charged_minor: number
  paid_minor: number
  outstanding_minor: number
  deposits_held_minor: number
  cancelled_count: number
  /** Money taken against a cancelled booking, which the agency is still holding. */
  to_refund_minor: number
}

/** One currency's worth of money held for a customer against no booking. */
export type CustomerAccountBalanceRow = {
  currency: string
  on_account_minor: number
}

export type CustomerDuplicateRow = {
  customer_id: string
  display_name: string
  archived_at: string | null
  match_reason: string
  match_strength: 'strong' | 'weak'
}

export type CustomerUsageRow = {
  rentals_count: number
  driver_on_count: number
  payments_count: number
  documents_count: number
  can_delete: boolean
}

type RentalRow = {
  id: string
  organization_id: string
  reference: string
  vehicle_id: string
  customer_id: string
  status: RentalStatus
  starts_at: string
  ends_at: string
  pickup_location: string | null
  return_location: string | null
  currency: string
  daily_rate_minor: number
  pricing_model: RentalPricingModel
  base_charge_minor: number
  distance_rate_minor: number
  included_distance: number
  distance_unit: string
  estimated_distance: number | null
  /**
   * When this rental's distance is charged.
   *
   * `upfront_estimate` means the estimate was billed with the contract and is
   * reconciled against the odometer at return; `on_return` means the whole of
   * the distance is charged when the vehicle comes back. A property of the
   * agreement, not of the pricing model: every rental agreed before WP5A reads
   * `on_return`, and a later change of policy must never restate one.
   */
  distance_billing: RentalDistanceBilling
  /**
   * The structured fuel, late-return and damage policy in force when this
   * rental was created. Immutable, and null for every rental agreed before
   * E-1 to E-4 existed -- which is the honest snapshot for one that was never
   * agreed under a structured policy at all. The server writes it; a client
   * that states one has it discarded.
   */
  rental_policy_terms: Json | null
  /**
   * When a member of staff recorded that the agreed protection was reviewed
   * with the customer, and who did it. Cleared if the protection afterwards
   * changes, because what was reviewed is then no longer what is agreed. Not a
   * customer signature: the contract carries that.
   */
  protection_terms_acknowledged_at: string | null
  protection_terms_acknowledged_by: string | null
  billable_days: number | null
  subtotal_minor: number
  extras_minor: number
  discount_minor: number
  tax_minor: number
  total_minor: number
  deposit_minor: number
  /** Standalone, explicitly classified credits that reduce customer obligation. */
  customer_obligation_credit_minor: number
  /** Rental charges settled. Deposits are excluded — see deposit_held_minor. */
  amount_paid_minor: number
  /** Refundable deposit actually held. Derived from payments; never revenue. */
  deposit_held_minor: number
  /** Generated column. */
  balance_due_minor: number
  /** Generated column. */
  payment_status: RentalPaymentStatus
  /** The rate applied to this contract, frozen against later agency changes. */
  tax_rate_bps: number
  tax_label: string | null
  /** True when this rental was created through the DR-B2 charge-tax contract. */
  tax_contract_v2: boolean
  /** Tax identities inherited by system-generated lines on this rental. */
  tax_default_ids: string[]
  pickup_odometer: number | null
  return_odometer: number | null
  pickup_fuel_percent: number | null
  return_fuel_percent: number | null
  picked_up_at: string | null
  returned_at: string | null
  pickup_condition_notes: string | null
  return_condition_notes: string | null
  pickup_recorded_by: string | null
  return_recorded_by: string | null
  confirmed_at: string | null
  /** The return date first agreed, kept when the hire is extended. */
  original_ends_at: string | null
  extension_count: number
  notes: string | null
  cancelled_at: string | null
  cancelled_by: string | null
  cancellation_reason: string | null
  /**
   * When the agency recorded that the customer never collected the vehicle.
   *
   * Outside the column-level update grant, so only public.rental_record_no_show
   * can write it. A fact a client could set is a fact nobody can rely on.
   */
  no_show_at: string | null
  /**
   * What is on file about protection for this rental.
   *
   * `not_recorded` is the default for every rental that predates the
   * capability and is never written by a new checkout: it exists so history
   * can say that nothing is known. `not_applicable` means none was offered or
   * eligible, and is deliberately a different value from `declined` so the two
   * are told apart by reading this column rather than by guessing from the
   * absence of a charge. `declined` is only ever written by an explicit staff
   * action and is never backfilled.
   *
   * Outside the column-level update grant and guarded by a trigger: it follows
   * the protection actually recorded on the rental, or
   * public.rental_record_protection_decision. A client cannot set it.
   */
  protection_decision: ProtectionDecision
  /** Server timestamp. Never a customer signature. */
  protection_decision_at: string | null
  protection_decision_by: string | null
  /**
   * The package the decision concerns. Null on an accepted rental means more
   * than one protection selection is recorded and no single package can be
   * attributed -- the legacy multi-protection shape -- or that the package has
   * since been deleted.
   */
  protection_package_id: string | null
  /**
   * The commercial terms frozen when the decision was recorded. Frozen once
   * per selection, so a later catalogue edit cannot restate what was agreed.
   */
  protection_terms: Json | null
  completed_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

/**
 * The frozen contract document.
 *
 * Written once by rental_issue_contract() and never updated, so the PDF renders
 * from this rather than from live rows: correcting a surname or re-plating a
 * vehicle must not silently rewrite an agreement somebody already signed.
 */
export type ContractSnapshot = {
  presentation?: 'hire-unit-v1'
  issued_at: string
  version: number
  contract_number: string
  agency: {
    name: string
    legal_name: string | null
    tax_identifier: string | null
    email: string | null
    phone: string | null
    website: string | null
    address_line1: string | null
    address_line2: string | null
    city: string | null
    region: string | null
    postal_code: string | null
    country_code: string | null
    logo_path: string | null
    time_zone: string
    locale: string
  }
  vehicle: {
    id: string
    make: string
    model: string
    model_year: number | null
    registration_plate: string
    vin: string | null
    color: string | null
    fuel_type: FuelType | null
    transmission: TransmissionType | null
    seats: number | null
  }
  renter: {
    id: string
    display_name: string
    customer_type: CustomerType
    email: string | null
    phone: string | null
    date_of_birth: string | null
    nationality_country_code: string | null
    address_line1: string | null
    address_line2: string | null
    city: string | null
    region: string | null
    postal_code: string | null
    country_code: string | null
    identity_documents: ReadonlyArray<{
      document_type: CustomerDocumentType
      document_number: string
      issuing_country: string | null
      expires_on: string | null
    }>
  }
  drivers: ReadonlyArray<{
    customer_id: string
    display_name: string
    role: RentalDriverRole
    license_number: string | null
    license_country: string | null
    license_expires_on: string | null
    license_classes: string[] | null
  }>
  rental: {
    starts_at: string
    ends_at: string
    original_ends_at: string | null
    pickup_location: string | null
    return_location: string | null
    billable_days: number | null
    daily_rate_minor: number
    notes: string | null
  }
  pricing: {
    currency: string
    subtotal_minor: number
    discount_minor: number
    tax_minor: number
    tax_rate_bps: number
    tax_label: string | null
    total_minor: number
    deposit_minor: number
    line_items: ReadonlyArray<{
      kind: RentalChargeKind
      description: string
      quantity: number
      unit_amount_minor: number
      amount_minor: number
      is_taxable: boolean
    }>
    /** Immutable tax facts added to contracts issued after MP026-DR-B3. */
    tax_document?: {
      tax_treatment?: string | null
      allocation_available?: boolean | null
      legacy?: {
        tax_version_id?: string | null
        tax_code?: string | null
        display_name?: string | null
        rate_ppm?: number | null
        registration_identifier?: string | null
        taxable_base_minor?: number | null
        tax_minor?: number | null
      } | null
      components?: ReadonlyArray<{
        tax_id?: string | null
        tax_version_id?: string | null
        tax_code?: string | null
        display_name?: string | null
        rate_ppm?: number | null
        registration_identifier?: string | null
        taxable_base_minor?: number | null
        tax_minor?: number | null
      }> | null
    } | null
  }
  handover: {
    picked_up_at: string | null
    pickup_odometer: number | null
    pickup_fuel_percent: number | null
    pickup_condition_notes: string | null
    returned_at: string | null
    return_odometer: number | null
    return_fuel_percent: number | null
    return_condition_notes: string | null
  }
  terms: {
    version: number
    contract_terms: string | null
    fuel_policy: string | null
    mileage_policy: string | null
    late_return_policy: string | null
    damage_policy: string | null
    deposit_policy: string | null
    footer: string | null
  }
  units: { distance: string; volume: string }
  /**
   * How the hire is priced, as agreed.
   *
   * Optional because every contract issued before WP5A was signed without it.
   * A missing block means a daily hire with unlimited distance, which is what
   * those contracts were.
   */
  terms_pricing?: {
    pricing_model: RentalPricingModel
    base_charge_minor: number
    distance_rate_minor: number
    included_distance: number
    distance_unit: string
    estimated_distance: number | null
    usage_based: boolean
  }
}

/** One row of the rentals list, with the joined facts the screen shows. */
/**
 * The rentals board with every deposit figure beside each contract.
 *
 * Reads through `public.rental_board`, so it carries every board column and
 * adds eight derived by `app.rental_deposit_position`. The deposit columns are
 * derived, never stored: nothing writes them and nothing may recompute them.
 */
type RentalBoardDepositsRow = RentalBoardRow & {
  deposit_required_minor: number
  deposit_collected_minor: number
  deposit_applied_minor: number
  deposit_refunded_minor: number
  deposit_outstanding_minor: number
  deposit_release_pending_minor: number
  deposit_available_minor: number
  deposit_settlement: string
}

type RentalBoardRow = {
  id: string
  organization_id: string
  reference: string
  status: RentalStatus
  starts_at: string
  ends_at: string
  pickup_location: string | null
  return_location: string | null
  currency: string
  total_minor: number
  amount_paid_minor: number
  balance_due_minor: number
  deposit_minor: number
  deposit_held_minor: number
  payment_status: RentalPaymentStatus
  picked_up_at: string | null
  returned_at: string | null
  extension_count: number
  created_at: string
  vehicle_id: string
  vehicle_make: string
  vehicle_model: string
  vehicle_model_year: number | null
  vehicle_plate: string
  customer_id: string
  customer_name: string
  customer_type: CustomerType
  primary_driver_id: string | null
  primary_driver_name: string | null
  /** The renter pays; the primary driver drives. Often, but not always, one person. */
  renter_is_not_driver: boolean
  driver_count: number
  is_overdue: boolean
  contract_version: number | null
  contract_status: ContractStatus | null
  contract_pdf_path: string | null
  contract_signed_at: string | null
}

type CustomerRentalObligationRow = {
  rental_id: string
  organization_id: string
  customer_id: string
  adjusted_obligation_minor: number
}

/**
 * public.rental_schedule — the fleet timeline's read model.
 *
 * Narrower than the board on purpose: a schedule block cannot show a charge
 * breakdown. It carries the two facts a timeline cannot derive for itself —
 * whether the hire is late, and what that vehicle is committed to next.
 */
type RentalScheduleRow = {
  id: string
  organization_id: string
  reference: string
  status: RentalStatus
  starts_at: string
  ends_at: string
  original_ends_at: string | null
  pickup_location: string | null
  return_location: string | null
  picked_up_at: string | null
  returned_at: string | null
  extension_count: number

  currency: string
  total_minor: number
  balance_due_minor: number
  deposit_held_minor: number
  payment_status: RentalPaymentStatus

  vehicle_id: string
  vehicle_make: string
  vehicle_model: string
  vehicle_plate: string

  customer_id: string
  customer_name: string
  primary_driver_id: string | null
  primary_driver_name: string | null
  renter_is_not_driver: boolean
  driver_count: number

  /** Active, past its return time, and not yet returned. Derived, never stored. */
  is_overdue: boolean

  next_rental_id: string | null
  next_rental_reference: string | null
  next_rental_starts_at: string | null
  /** Minutes between this hire ending and the next beginning; negative is impossible. */
  turnaround_minutes: number | null

  contract_version: number | null
  contract_status: ContractStatus | null
  /** A contract exists and has not been superseded, so a move must amend it. */
  has_live_contract: boolean
}

type RentalConflictRow = {
  rental_id: string
  reference: string
  status: RentalStatus
  starts_at: string
  ends_at: string
  customer_name: string
}

export type RentalAssignmentHistoryRow = {
  assignment_id: string
  vehicle_id: string
  registration_plate: string
  state: RentalAssignmentState
  reason: RentalAssignmentReason
  scheduled_starts_at: string
  scheduled_ends_at: string
  started_at: string | null
  ended_at: string | null
  blocks_availability: boolean
  inspection_count: number
}

export type AssignmentFeatureEligibilityRow = {
  enabled: boolean
  can_view_history: boolean
  can_swap: boolean
}

/**
 * public.rental_deposit_releases — authorization to return deposit money.
 *
 * An open row (neither settled nor cancelled) RESERVES funds: they are still
 * held, but committed, so they cannot also be applied to a charge or refunded
 * through another route. It is not itself a refund — the refund is an outbound
 * deposit payment, linked back here when the money actually moves.
 */
export type RentalDepositReleaseRow = {
  id: string
  organization_id: string
  rental_id: string
  amount_minor: number
  currency: string
  reason: string | null
  authorized_at: string
  authorized_by: string | null
  settled_payment_id: string | null
  settled_at: string | null
  /**
   * How much of this authorization has actually been refunded. Outstanding
   * authorization is `amount_minor - settled_minor`; the row closes when they
   * meet, and `amount_minor` is never rewritten.
   */
  settled_minor: number
  cancelled_at: string | null
  cancelled_by: string | null
  cancel_reason: string | null
  created_at: string
  updated_at: string
}

export type RentalUsageRow = {
  line_item_count: number
  payment_count: number
  contract_count: number
  photo_count: number
  driver_count: number
  can_delete: boolean
}

type RentalLineItemRow = {
  id: string
  organization_id: string
  rental_id: string
  kind: RentalChargeKind
  description: string
  quantity: number
  unit_amount_minor: number
  /** Signed: a discount line is negative. */
  amount_minor: number
  currency: string
  is_taxable: boolean
  /** Whether this line has an explicit DR-B2 tax selection decision. */
  tax_selection_recorded: boolean
  sort_order: number
  /** For a distance line, which kind it is. Null for every other kind of charge. */
  distance_role: RentalDistanceRole | null
  /**
   * The charge this line reverses, or null for an ordinary charge.
   *
   * A correction after a rental is committed is posted as a mirrored line
   * rather than by editing or deleting the original, so what was charged and
   * what was taken back both stay on the contract.
   */
  reverses_line_item_id: string | null
  /** Why the reversal was posted. Required on a reversal, null otherwise. */
  reversal_reason: string | null
  /**
   * How many times this charge has been financially restated. NOT NULL,
   * default 0.
   *
   * Maintained entirely by `app.bump_rental_line_item_revision`, which raises
   * it only when the amount, quantity, unit amount or tax treatment changes --
   * renaming a line is not a revision. No client writes it, which is why it is
   * absent from Insert and frozen on Update below. It is in the row type
   * because `public.rental_line_item_deposits` returns it and a reader of that
   * projection could not otherwise see it.
   */
  revision_no: number
  created_by: string | null
  created_at: string
  updated_at: string
}

/** When the distance on a rental is charged. See `rentals.distance_billing`. */
export type RentalDistanceBilling = 'on_return' | 'upfront_estimate'

/**
 * What a distance line is.
 *
 * `actual` is the whole charge worked out at return. `estimate` is what was
 * billed with the contract, and `reconciliation` is the difference settled
 * against it — so the effective distance charge is the pair added together,
 * and nothing anywhere adds the actual charge on top of the estimate.
 *
 * `correction` is the fourth, added to the enum by 20261203101000: a return
 * reading put right after the fact. Like a reconciliation it can be negative
 * without anybody having agreed a discount, and
 * `app.recalculate_rental_totals` keeps both of them out of the discount
 * bucket for that reason.
 */
export type RentalDistanceRole = 'actual' | 'estimate' | 'reconciliation' | 'correction'

/**
 * What recording a return reading would do to the money.
 *
 * Every figure comes from the server, including the tax, because working the
 * tax out in the browser as a percentage of the adjustment drifts from the
 * recalculated total by a minor unit now and again — and a preview that
 * disagrees with the result by a cent is a preview nobody trusts.
 *
 * The distance fields are null until both odometer readings exist: before the
 * vehicle is handed over there is nothing to reconcile, and showing zero
 * would read as "nothing was driven" rather than "nobody knows yet".
 */
export interface RentalDistanceReconciliationRow {
  pricing_model: RentalPricingModel
  distance_billing: RentalDistanceBilling
  distance_unit: string
  currency: string
  tax_rate_bps: number
  pickup_odometer: number | null
  return_odometer: number | null
  estimated_distance: number | null
  actual_distance: number | null
  /** Actual less estimated. Negative when less was driven than expected. */
  distance_difference: number | null
  allowance: number
  billable_distance: number | null
  distance_rate_minor: number
  /** What the estimate actually put on the contract. Zero when none was billed. */
  estimated_charge_minor: number
  actual_charge_minor: number | null
  /** Signed: what the settlement adds to, or takes off, the charges. */
  adjustment_minor: number | null
  tax_adjustment_minor: number | null
  total_adjustment_minor: number | null
  total_before_minor: number
  total_after_minor: number
  /** Received, not invoiced. */
  payments_minor: number
  /** Negative means the customer has overpaid. */
  balance_after_minor: number
}

export type RentalAmendmentKind = 'reprice' | 'extension'

type RentalPricingAmendmentRow = {
  id: string
  organization_id: string
  rental_id: string
  /** The hire line restated, or null where the charge line has since gone. */
  line_item_id: string | null
  kind: RentalAmendmentKind
  previous_amount_minor: number
  revised_amount_minor: number
  /** Generated: revised less previous. Signed. */
  difference_minor: number
  currency: string
  /** Only the fields that moved, each as `{ from, to }`. */
  changes: Json
  /** The issued contract version in force at the time, or null if none was. */
  contract_version: number | null
  reason: string | null
  amended_by: string | null
  amended_at: string
}

type RentalContractRow = {
  id: string
  organization_id: string
  rental_id: string
  version: number
  contract_number: string
  /** The frozen document. Rendered from this alone; never rewritten. */
  snapshot: ContractSnapshot
  terms_version: number
  status: ContractStatus
  issued_at: string
  issued_by: string | null
  signed_at: string | null
  renter_signature_path: string | null
  renter_signature_name: string | null
  agency_signature_path: string | null
  agency_signature_name: string | null
  pdf_path: string | null
  pdf_generated_at: string | null
  pdf_sha256: string | null
  pdf_byte_size: number | null
  superseded_at: string | null
  supersede_reason: string | null
  created_at: string
  updated_at: string
}

/**
 * An invoice or a credit note.
 *
 * One table for both, because a credit note is the same document with the
 * opposite sign and its own number series. `snapshot` is the authority for
 * what the document says; the `*_minor` columns beside it are mirrored out of
 * it so a list can be sorted and filtered without unpacking jsonb per row.
 */
type RentalInvoiceRow = {
  id: string
  organization_id: string
  rental_id: string
  kind: InvoiceKind
  status: InvoiceStatus
  /** Null while a draft. Taken at issue, from the agency own counter, once. */
  document_number: string | null
  /** Only ever set on a credit note. */
  credits_invoice_id: string | null
  version: number
  /** The frozen document. Rendered from this alone; never rewritten. */
  snapshot: Json
  currency: string
  subtotal_minor: number
  discount_minor: number
  tax_minor: number
  total_minor: number
  tax_rate_bps: number
  tax_label: string | null
  /** Stated on the document, never counted as settlement. */
  deposit_held_minor: number
  issue_idempotency_key: string | null
  issued_at: string | null
  issued_by: string | null
  voided_at: string | null
  voided_by: string | null
  void_reason: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

/**
 * Which invoice a payment was for.
 *
 * Records a decision; the money itself moves through `customer_apply_credit`,
 * so an invoice's paid figure still comes from its rental and nothing is
 * counted twice. A reversal is a second row with a negative amount naming
 * the first — there is no update and no delete.
 */
type PaymentAllocationRow = {
  id: string
  organization_id: string
  payment_id: string
  invoice_id: string
  /** Positive on an allocation, negative on a reversal. Never zero. */
  amount_minor: number
  currency: string
  reverses_allocation_id: string | null
  reversal_reason: string | null
  idempotency_key: string | null
  created_by: string | null
  created_at: string
}

/** One payment, and how much of it is still looking for an invoice. */
/**
 * Where a rental stands against the invoice it has issued.
 *
 * An issued document is frozen; a rental is not. This is the comparison —
 * derived on read, never stored, so it cannot disagree with either.
 */
export type RentalInvoicePositionState =
  'not_invoiced' | 'current' | 'understated' | 'overstated' | 'fully_credited'

type RentalInvoicePositionRow = {
  rental_id: string
  currency: string
  /** What the rental charges now. */
  rental_total_minor: number
  live_invoice_id: string | null
  live_invoice_number: string | null
  live_invoice_issued_at: string | null
  /** What the document said on the day it was issued. */
  invoiced_total_minor: number
  credited_minor: number
  net_invoiced_minor: number
  /** Positive when the rental now charges more than the document states. */
  difference_minor: number
  state: RentalInvoicePositionState
  amendments_since: number
  extensions_since: number
  charges_added_minor: number
  distance_reconciled: boolean
}

/** What one incident has cost, one row per currency. Never a single sum. */
type IncidentCostRow = {
  currency: string
  amount_minor: number
}

/** What a rental's return reading was before somebody put it right. */
type RentalOdometerCorrectionRow = {
  id: string
  organization_id: string
  rental_id: string
  previous_odometer: number
  corrected_odometer: number
  /** Signed, stored, so every reader gets the same number. */
  difference: number
  /** The correction line this produced, where the rental charges for distance. */
  line_item_id: string | null
  amount_minor: number
  currency: string
  reason: string
  idempotency_key: string | null
  corrected_by: string | null
  corrected_at: string
}

/** What the agency owes a customer, and what became of it. */
export type CustomerMessageKind =
  | 'booking_confirmed'
  | 'rental_started'
  | 'pickup_reminder'
  | 'return_reminder'
  | 'rental_overdue'
  | 'rental_extended'
  | 'invoice_issued'
  | 'payment_receipt'
  | 'balance_reminder'
  | 'deposit_released'
  | 'rental_completed'

export type CustomerMessageState =
  | 'pending'
  | 'sent'
  | 'failed'
  /** Never sent, on purpose, with the reason in `last_detail`. */
  | 'suppressed'
  /** Tried enough times. A person has to decide what happens now. */
  | 'abandoned'

type CustomerMessageLogRow = {
  id: string
  organization_id: string
  customer_id: string | null
  customer_name: string | null
  rental_id: string | null
  rental_reference: string | null
  kind: CustomerMessageKind
  state: CustomerMessageState
  /** The address as it was when the event happened, not as it is now. */
  to_email: string
  to_name: string
  context: Json
  attempts: number
  next_attempt_at: string
  /** A short category, never a provider payload and never a key. */
  last_detail: string | null
  created_at: string
  sent_at: string | null
  /** Whether the customer could have declined this one. */
  is_reminder: boolean
}

type PaymentReconciliationRow = {
  payment_id: string
  customer_id: string | null
  currency: string
  amount_minor: number
  allocated_minor: number
  unallocated_minor: number
  status: 'void' | 'unallocated' | 'part_allocated' | 'allocated'
}

/** One document with its settlement worked out from live payments. */
type RentalInvoiceDetailRow = {
  id: string
  rental_id: string
  kind: InvoiceKind
  status: InvoiceStatus
  document_number: string | null
  version: number
  currency: string
  subtotal_minor: number
  discount_minor: number
  tax_minor: number
  total_minor: number
  deposit_held_minor: number
  issued_at: string | null
  credited_minor: number
  /** Rental charges only. A deposit is money held, not money earned. */
  paid_minor: number
  outstanding_minor: number
  settlement: 'draft' | 'void' | 'outstanding' | 'part_settled' | 'settled'
  snapshot: Json
}

type RentalConditionPhotoRow = {
  id: string
  organization_id: string
  rental_id: string
  phase: RentalConditionPhase
  storage_path: string
  content_type: string
  byte_size: number
  caption: string | null
  uploaded_by: string | null
  uploaded_at: string
}

type RentalDriverRow = {
  id: string
  organization_id: string
  rental_id: string
  customer_id: string
  driver_role: RentalDriverRole
  license_number: string | null
  license_country: string | null
  license_expires_on: string | null
  created_at: string
  updated_at: string
}

type PaymentRow = {
  id: string
  organization_id: string
  rental_id: string | null
  customer_id: string | null
  direction: PaymentDirection
  purpose: PaymentPurpose
  method: PaymentMethod
  amount_minor: number
  currency: string
  paid_at: string
  reference: string | null
  notes: string | null
  recorded_by: string | null
  /** Reversal, not deletion. Voided entries stay visible and count nowhere. */
  voided_at: string | null
  voided_by: string | null
  void_reason: string | null
  /** Set by the client so a retried request cannot become a second payment. */
  idempotency_key: string | null
  /**
   * The two legs of a deposit deduction share one of these. An internal
   * transfer, never a customer payment: the reports exclude it from every cash
   * figure, and the ledger shows the pair as one entry.
   *
   * Written only by the authorized deposit functions. A client INSERT or
   * UPDATE that sets it is refused by app.guard_payment_transfer_columns,
   * which is why it is absent from Insert and Update below.
   */
  deposit_transfer_id: string | null
  /**
   * RD-4. The two halves of a transfer between a booking and the same
   * customer's account share one of these. Non-null means this row is an
   * internal movement, never external cash, and no report counts it.
   */
  account_transfer_id: string | null
  /** The charge an applied deposit settled. Set with the pair above. */
  settles_line_item_id: string | null
  created_at: string
  updated_at: string
}

/** One customer's money across every contract — see customer_payment_ledger. */
type CustomerPaymentLedgerRow = {
  id: string
  organization_id: string
  customer_id: string | null
  rental_id: string | null
  direction: PaymentDirection
  purpose: PaymentPurpose
  method: PaymentMethod
  amount_minor: number
  currency: string
  paid_at: string
  reference: string | null
  notes: string | null
  voided_at: string | null
  void_reason: string | null
  /** Null for money held against the customer rather than a booking. */
  rental_reference: string | null
  rental_status: RentalStatus | null
  /**
   * The two halves of a deposit deduction share one of these. Neither is a
   * payment the customer made nor a refund they received.
   */
  deposit_transfer_id: string | null
  settles_line_item_id: string | null
  /**
   * RD-4. The two halves of a transfer between a booking and this customer's
   * own account share one of these. Structural, not a note: the interface
   * used to tell transfers apart by reading `notes`, which whoever records a
   * payment can edit.
   */
  account_transfer_id: string | null
}

/**
 * How much of a payment is still looking for an invoice.
 *
 * `spent_elsewhere` is nothing allocated and nothing left to allocate: the
 * money arrived on the account and went out another way — applied to a
 * booking, paid back, moved. See MP-022.
 */
export type PaymentAllocationStatus =
  | 'void'
  | 'not_allocatable'
  | 'unallocated'
  | 'part_allocated'
  | 'allocated'
  /** Received, but the account it sat on has since been emptied another way. MP-022. */
  | 'spent_elsewhere'
  /** Received and still held, but an earlier receipt carries the claim on it. MP-024. */
  | 'counted_elsewhere'

/**
 * Every payment the agency has taken — see payment_ledger.
 *
 * A projection of `payments`, not a second record of it. `allocated_minor`
 * and the status are derived at read time from `payment_allocations`.
 */
type PaymentLedgerRow = {
  id: string
  organization_id: string
  customer_id: string | null
  customer_name: string | null
  customer_type: CustomerType | null
  rental_id: string | null
  rental_reference: string | null
  rental_status: RentalStatus | null
  direction: PaymentDirection
  purpose: PaymentPurpose
  method: PaymentMethod
  amount_minor: number
  currency: string
  paid_at: string
  reference: string | null
  notes: string | null
  voided_at: string | null
  void_reason: string | null
  /** An internal deposit transfer: neither money received nor money refunded. */
  deposit_transfer_id: string | null
  settles_line_item_id: string | null
  allocated_minor: number
  unallocated_minor: number
  /**
   * What may actually be assigned: the lower of what is unallocated and what
   * the customer's account still holds. Not the same figure as
   * `unallocated_minor` once money has left the account another way.
   */
  allocatable_minor: number
  /** Whether `payment_allocate` would accept this payment at all. */
  is_allocatable: boolean
  allocation_status: PaymentAllocationStatus
  recorded_by: string | null
  created_at: string
}

/** Which invoice each payment was assigned to — see allocation_ledger. */
type AllocationLedgerRow = {
  id: string
  organization_id: string
  payment_id: string
  invoice_id: string
  /** Positive on an allocation, negative on a reversal. Never zero. */
  amount_minor: number
  currency: string
  reverses_allocation_id: string | null
  reversal_reason: string | null
  is_reversal: boolean
  reversed_by_allocation_id: string | null
  reversed_at: string | null
  /** An original decision that has not since been reversed. */
  is_effective: boolean
  invoice_number: string | null
  invoice_kind: InvoiceKind
  invoice_status: InvoiceStatus
  invoice_total_minor: number
  rental_id: string | null
  rental_reference: string | null
  rental_status: RentalStatus | null
  customer_id: string | null
  customer_name: string | null
  paid_at: string
  method: PaymentMethod
  payment_reference: string | null
  created_by: string | null
  created_at: string
}

/** How an invoice's settlement figure was arrived at — see invoice_ledger. */
export type InvoiceSettlementBasis =
  /** Allocations naming this document. Used where a booking has several. */
  | 'allocations'
  /** The booking's own payments. Used where it has one issued invoice. */
  | 'rental_payments'
  /** Nothing to settle: a credit note, a draft, or a voided document. */
  | 'none'

/** Whether a document has been credited, and by how much — see invoice_ledger. */
export type InvoiceCreditStatus = 'none' | 'partly_credited' | 'fully_credited' | 'credit_note'

/** Where a document stands as money to collect — see invoice_ledger. */
export type InvoiceSettlementStatus =
  | 'paid'
  | 'part_paid'
  | 'unpaid'
  /** Credited in full: still a document, no longer money anybody will collect. */
  | 'not_collectible'
  /** A credit note, a draft or a voided document. */
  | 'not_applicable'

/**
 * Every invoice and credit note with where it stands — see invoice_ledger.
 *
 * Three separate statuses, deliberately: `status` is the document's own
 * lifecycle, `credit_status` is what has been credited against it, and
 * `settlement` is what is left to collect. A single badge answering all three
 * is how a fully credited invoice ends up reading as paid.
 *
 * `settled_minor` follows `settlement_basis`, which says what the records
 * actually support. See the migration for why a booking with two issued
 * invoices cannot attribute its payments to either.
 */
type InvoiceLedgerRow = {
  id: string
  organization_id: string
  rental_id: string
  kind: InvoiceKind
  status: InvoiceStatus
  document_number: string | null
  credits_invoice_id: string | null
  version: number
  currency: string
  subtotal_minor: number
  discount_minor: number
  tax_minor: number
  total_minor: number
  deposit_held_minor: number
  issued_at: string | null
  voided_at: string | null
  void_reason: string | null
  created_at: string
  rental_reference: string | null
  rental_status: RentalStatus | null
  customer_id: string | null
  customer_name: string | null
  customer_type: CustomerType | null
  /** Issued credit notes against this document. */
  credited_minor: number
  /** Allocations naming this document, net of reversals. */
  allocated_minor: number
  /** What the booking has received in rental charges, however many documents it has. */
  rental_paid_minor: number
  settlement_basis: InvoiceSettlementBasis
  settled_minor: number
  outstanding_minor: number
  credit_status: InvoiceCreditStatus
  settlement: InvoiceSettlementStatus
}

/** One currency's worth of an agency's invoicing — see invoice_summary. */
export interface InvoiceSummaryRow {
  currency: string
  invoices_issued: number
  invoices_total_minor: number
  credit_notes_issued: number
  credit_notes_total_minor: number
  net_invoiced_minor: number
  outstanding_minor: number
  outstanding_documents: number
}

/** One currency's worth of an agency's money — see money_summary. */
export interface MoneySummaryRow {
  currency: string
  assignable_minor: number
  assignable_payments: number
  assignable_customers: number
  outstanding_minor: number
  outstanding_rentals: number
  allocated_minor: number
  allocation_count: number
}

/**
 * Every booking still owing money — see outstanding_balances.
 *
 * Completed and cancelled hires are included deliberately: an unpaid balance
 * never blocks a return, so the finished ones are exactly the bookings most
 * likely to go uncollected.
 */
type OutstandingBalanceRow = {
  rental_id: string
  organization_id: string
  reference: string
  status: RentalStatus
  currency: string
  total_minor: number
  amount_paid_minor: number
  balance_due_minor: number
  payment_status: RentalPaymentStatus
  starts_at: string
  ends_at: string
  returned_at: string | null
  is_finished: boolean
  is_overdue: boolean
  /** Days since the money fell due. Never negative. */
  days_outstanding: number
  customer_id: string
  customer_name: string
  customer_type: CustomerType
  customer_email: string | null
  customer_phone: string | null
  invoice_id: string | null
  invoice_number: string | null
  invoice_status: InvoiceStatus | null
  invoice_issued_at: string | null
  vehicle_id: string
  vehicle_plate: string
}

type ExpenseRow = {
  id: string
  organization_id: string
  /** Set only for an allocation of 'vehicle'; a rental cost reads its car through the hire. */
  vehicle_id: string | null
  rental_id: string | null
  category_id: string
  vendor_id: string | null
  allocation: ExpenseAllocation
  status: ExpenseStatus
  source: ExpenseSource
  description: string | null
  /** Gross total paid. The tax below is part of it, never added to it. */
  amount_minor: number
  tax_amount_minor: number
  tax_rate_bps: number | null
  tax_label: string | null
  currency: string
  /** The business date. `created_at` is when the receipt was typed in. */
  incurred_on: string
  payment_method: PaymentMethod | null
  reference: string | null
  notes: string | null
  odometer: number | null
  voided_at: string | null
  voided_by: string | null
  void_reason: string | null
  /** Reserved for the Financing module; always null for a hand-recorded cost. */
  financing_plan_id: string | null
  created_by: string | null
  created_at: string
  updated_by: string | null
  updated_at: string
}

export type IncidentRow = {
  id: string
  organization_id: string
  reference: string
  incident_type: IncidentType
  status: IncidentStatus
  vehicle_id: string
  rental_id: string | null
  customer_id: string | null
  occurred_at: string
  location: string | null
  description: string
  reported_by: string
  responsibility: IncidentResponsibility
  towing_provider: string | null
  towing_reference: string | null
  insurance_provider: string | null
  insurance_claim_reference: string | null
  resolution_notes: string | null
  resolved_at: string | null
  resolved_by: string | null
  created_at: string
  updated_at: string
}

export type IncidentAttachmentRow = {
  id: string
  organization_id: string
  incident_id: string
  kind: IncidentAttachmentKind
  storage_path: string
  file_name: string
  content_type: string
  byte_size: number
  uploaded_by: string
  created_at: string
}

type ExpenseCategoryRow = {
  id: string
  organization_id: string
  name: string
  description: string | null
  /** Stable handle for the seeded set, so a rename cannot break anything. */
  system_key: string | null
  is_system: boolean
  default_allocation: ExpenseAllocation | null
  sort_order: number
  archived_at: string | null
  created_at: string
  updated_at: string
}

type ExpenseVendorRow = {
  id: string
  organization_id: string
  name: string
  /** Generated: upper-cased with runs of whitespace collapsed. */
  name_normalized: string
  email: string | null
  phone: string | null
  tax_identifier: string | null
  address: string | null
  notes: string | null
  archived_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

type ExpenseAttachmentRow = {
  id: string
  organization_id: string
  expense_id: string
  kind: ExpenseDocumentKind
  storage_path: string
  file_name: string
  content_type: string
  byte_size: number
  sha256: string | null
  uploaded_by: string | null
  uploaded_at: string
}

/**
 * public.expense_ledger — one cost with its category, vendor, vehicle and
 * contract already resolved. The vehicle on a rental cost is read through the
 * hire, so the two can never disagree.
 */
type ExpenseLedgerRow = {
  id: string
  organization_id: string
  incurred_on: string
  description: string | null
  amount_minor: number
  tax_amount_minor: number
  net_amount_minor: number
  tax_rate_bps: number | null
  tax_label: string | null
  currency: string
  status: ExpenseStatus
  source: ExpenseSource
  allocation: ExpenseAllocation
  payment_method: PaymentMethod | null
  reference: string | null
  notes: string | null
  odometer: number | null
  category_id: string
  category_name: string
  category_system_key: string | null
  category_archived: boolean
  vendor_id: string | null
  vendor_name: string | null
  vendor_archived: boolean
  effective_vehicle_id: string | null
  vehicle_plate: string | null
  vehicle_make: string | null
  vehicle_model: string | null
  vehicle_archived: boolean
  rental_id: string | null
  rental_reference: string | null
  attachment_count: number
  voided_at: string | null
  void_reason: string | null
  created_by: string | null
  created_at: string
  updated_by: string | null
  updated_at: string
  /**
   * The maintenance record this cost is attached to, if any. Appended to the
   * view so the attachment is visible on the expense screens: the database
   * refuses to let an attached cost change vehicle or allocation, and a
   * refusal the interface cannot explain is worse than no refusal at all.
   */
  maintenance_id: string | null
  /**
   * The incident this cost came from, where it did not become maintenance
   * work — MP-006. Exposed for the same reason `maintenance_id` is: the
   * database refuses to move a linked cost off the incident's vehicle, and a
   * refusal the interface cannot explain is worse than no refusal at all.
   */
  incident_id: string | null
  incident_reference: string | null
}

/** One row per currency: this product never adds two together. */
export type ExpenseSummaryRow = {
  currency: string
  total_minor: number
  overhead_minor: number
  vehicle_minor: number
  rental_minor: number
  tax_minor: number
  expense_count: number
  voided_count: number
}

export type ExpenseCategoryBreakdownRow = {
  category_id: string
  category_name: string
  currency: string
  total_minor: number
  expense_count: number
}

/**
 * Revenue less the costs directly attributable to one vehicle. Excludes agency
 * overhead, financing and depreciation — a contribution, not a profit.
 */
export type VehicleOperatingSummaryRow = {
  currency: string
  rental_revenue_minor: number
  direct_expense_minor: number
  vehicle_expense_minor: number
  rental_expense_minor: number
  operating_contribution_minor: number
  rental_count: number
  expense_count: number
}

export type RentalExpenseSummaryRow = {
  currency: string
  total_minor: number
  expense_count: number
}

export type DuplicateExpenseRow = {
  expense_id: string
  incurred_on: string
  description: string | null
  amount_minor: number
  currency: string
  vendor_name: string | null
  match_reason: string
  match_strength: string
}

/**
 * One material edit: what moved, from what, to what, by whom, when.
 * Written by a trigger; the application can only read it.
 */
type ExpenseChangeEventRow = {
  id: string
  organization_id: string
  expense_id: string
  kind: ExpenseChangeKind
  changes: Record<string, { from: unknown; to: unknown }>
  changed_by: string | null
  changed_at: string
  reason: string | null
}

export type DuplicateVendorRow = {
  vendor_id: string
  name: string
  archived_at: string | null
  match_reason: string
  match_strength: string
}

export type ExpenseUsageRow = {
  expense_count: number
  can_delete: boolean
}

/**
 * One financing arrangement for one vehicle.
 *
 * The nullable money columns are the point of the whole module. A NULL rate,
 * financed amount, instalment or balloon means the agency has not said — which
 * is a different fact from zero, and every total downstream treats it as one.
 */
type FinancingAgreementRow = {
  id: string
  organization_id: string
  vehicle_id: string
  lender_id: string
  agreement_type: FinancingAgreementType
  agreement_status: FinancingAgreementStatus
  mode: FinancingMode
  reference: string | null
  currency: string
  financed_amount_minor: number | null
  down_payment_amount_minor: number | null
  rate_bps: number | null
  installment_amount_minor: number | null
  installments_count: number | null
  payment_frequency: FinancingFrequency
  schedule_anchor_day: number
  balloon_minor: number | null
  starts_on: string
  ends_on: string | null
  first_payment_on: string | null
  payoff_on: string | null
  closure_reason: string | null
  schedule_revision: number
  notes: string | null
  activated_at: string | null
  closed_at: string | null
  closed_by: string | null
  created_by: string | null
  created_at: string
  updated_by: string | null
  updated_at: string
}

type LenderRow = {
  id: string
  organization_id: string
  name: string
  name_normalized: string
  kind: LenderKind
  email: string | null
  phone: string | null
  tax_identifier: string | null
  /** The agreement or customer number quoted to the lender. Never a credential. */
  account_reference: string | null
  address: string | null
  notes: string | null
  archived_at: string | null
  created_by: string | null
  created_at: string
  updated_by: string | null
  updated_at: string
}

type FinancingInstallmentRow = {
  id: string
  organization_id: string
  agreement_id: string
  sequence: number
  due_on: string
  expected_total_minor: number
  /** NULL when the split is unknown, which is normal for a payment plan. */
  expected_principal_minor: number | null
  expected_interest_minor: number | null
  expected_fees_minor: number
  remaining_principal_minor: number | null
  is_balloon: boolean
  revision: number
  created_at: string
}

/** principal + interest + fees + unallocated = amount, enforced by the database. */
type FinancingPaymentRow = {
  id: string
  organization_id: string
  agreement_id: string
  installment_id: string | null
  purpose: FinancingPaymentPurpose
  status: FinancingPaymentStatus
  paid_on: string
  currency: string
  amount_minor: number
  principal_minor: number
  interest_minor: number
  fees_minor: number
  unallocated_minor: number
  method: PaymentMethod | null
  reference: string | null
  notes: string | null
  voided_at: string | null
  voided_by: string | null
  void_reason: string | null
  recorded_by: string | null
  created_at: string
  updated_by: string | null
  updated_at: string
}

type FinancingDocumentRow = {
  id: string
  organization_id: string
  agreement_id: string
  kind: FinancingDocumentKind
  storage_path: string
  file_name: string
  content_type: string
  byte_size: number
  sha256: string | null
  document_on: string | null
  reference: string | null
  uploaded_by: string | null
  uploaded_at: string
}

type FinancingChangeEventRow = {
  id: string
  organization_id: string
  agreement_id: string
  payment_id: string | null
  kind: FinancingChangeKind
  changes: Record<string, { from: unknown; to: unknown }>
  reason: string | null
  changed_by: string | null
  changed_at: string
}

/** One instalment with what has actually been allocated to it. */
export type FinancingInstallmentStatusRow = {
  id: string
  organization_id: string
  agreement_id: string
  sequence: number
  due_on: string
  expected_total_minor: number
  expected_principal_minor: number | null
  expected_interest_minor: number | null
  expected_fees_minor: number
  remaining_principal_minor: number | null
  is_balloon: boolean
  revision: number
  currency: string
  agreement_status: FinancingAgreementStatus
  paid_minor: number
  principal_paid_minor: number
  interest_paid_minor: number
  fees_paid_minor: number
  unallocated_paid_minor: number
  payment_count: number
  outstanding_minor: number
  is_overdue: boolean
  state: FinancingInstallmentState
}

export type FinancingAgreementOverviewRow = FinancingAgreementRow & {
  vehicle_plate: string
  vehicle_make: string
  vehicle_model: string
  vehicle_archived: boolean
  lender_name: string
  lender_kind: LenderKind
  lender_archived: boolean
  cash_paid_minor: number
  principal_paid_minor: number
  interest_paid_minor: number
  fees_paid_minor: number
  unallocated_minor: number
  payment_count: number
  /** Interest plus fees. Never principal, never the unallocated part. */
  financing_cost_minor: number
  /** False when some payment's composition is unknown. */
  cost_complete: boolean
  /** NULL whenever the arithmetic cannot support a figure. */
  remaining_principal_minor: number | null
  principal_known: boolean
  scheduled_total_minor: number
  remaining_scheduled_minor: number
  overdue_minor: number
  overdue_count: number
  installment_rows: number
  next_due_on: string | null
  next_due_minor: number | null
}

export type FinancingProjectedInstallment = {
  sequence: number
  due_on: string
  expected_total_minor: number
  expected_principal_minor: number | null
  expected_interest_minor: number | null
  remaining_principal_minor: number | null
  is_balloon: boolean
}

export type FinancingDueObligationRow = {
  installment_id: string
  agreement_id: string
  vehicle_id: string
  vehicle_plate: string
  vehicle_make: string
  vehicle_model: string
  lender_name: string
  reference: string | null
  currency: string
  sequence: number
  due_on: string
  expected_total_minor: number
  outstanding_minor: number
  is_balloon: boolean
  is_overdue: boolean
  days_until_due: number
  state: FinancingInstallmentState
}

export type VehicleFinancingSummaryRow = {
  currency: string
  agreement_count: number
  active_agreement_count: number
  cash_paid_minor: number
  principal_paid_minor: number
  interest_paid_minor: number
  fees_paid_minor: number
  unallocated_minor: number
  financing_cost_minor: number
  cost_complete: boolean
  remaining_principal_minor: number | null
  principal_known: boolean
  overdue_minor: number
  next_due_on: string | null
  next_due_minor: number | null
}

export type OrganizationFinancingSummaryRow = {
  currency: string
  agreement_count: number
  active_agreement_count: number
  draft_agreement_count: number
  cash_paid_minor: number
  principal_paid_minor: number
  interest_paid_minor: number
  fees_paid_minor: number
  unallocated_minor: number
  financing_cost_minor: number
  cost_complete: boolean
  remaining_principal_minor: number | null
  /** Active agreements whose balance cannot be derived. Never counted as zero. */
  unknown_principal_count: number
  overdue_minor: number
  overdue_count: number
  due_soon_minor: number
  due_soon_count: number
}

export type DuplicateLenderRow = {
  lender_id: string
  name: string
  archived_at: string | null
  match_reason: string
  match_strength: string
}

export type DuplicateFinancingPaymentRow = {
  payment_id: string
  paid_on: string
  amount_minor: number
  reference: string | null
  match_reason: string
  match_strength: string
}

export type FinancingUsageRow = {
  agreement_count: number
  can_delete: boolean
}

/**
 * A linked telematics account. Carries no credential: the token lives in
 * Supabase Vault and its reference lives in a table the browser cannot name.
 */
type GpsProviderConnectionRow = {
  id: string
  organization_id: string
  provider: GpsProvider
  label: string
  base_url: string
  status: GpsConnectionStatus
  /** Bumped on rotation and disconnect, so a superseded sync cannot report health. */
  generation: number
  account_label: string | null
  unit_count: number | null
  last_verified_at: string | null
  last_sync_started_at: string | null
  last_sync_success_at: string | null
  last_sync_duration_ms: number | null
  last_error_category: string | null
  last_error_message: string | null
  last_error_at: string | null
  disabled_at: string | null
  disabled_by: string | null
  created_by: string | null
  created_at: string
  updated_by: string | null
  updated_at: string
}

type GpsUnitRow = {
  id: string
  organization_id: string
  connection_id: string
  /** Opaque, always text: a provider's integers do not get to lose precision. */
  external_id: string
  name: string
  device_uid: string | null
  hardware: string | null
  availability: GpsUnitAvailability
  capabilities: GpsCapability[]
  metadata: Record<string, unknown>
  first_seen_at: string
  last_seen_at: string
  missing_since: string | null
  created_at: string
  updated_at: string
}

type GpsUnitAssignmentRow = {
  id: string
  organization_id: string
  vehicle_id: string
  unit_id: string
  role: GpsAssignmentRole
  assigned_at: string
  assigned_by: string | null
  unassigned_at: string | null
  unassigned_by: string | null
  note: string | null
}

/** One row per device: the last known position, never a telemetry archive. */
type GpsPositionRow = {
  unit_id: string
  organization_id: string
  observed_at: string
  received_at: string
  latitude: number | null
  longitude: number | null
  position_valid: boolean
  speed_kph: number | null
  heading_deg: number | null
  altitude_m: number | null
  satellites: number | null
  ignition: boolean | null
  movement: GpsMovementState | null
  provider_online: boolean | null
  odometer_km: number | null
  engine_hours: number | null
  metadata: Record<string, unknown>
  updated_at: string
}

type GpsSyncRunRow = {
  id: string
  organization_id: string
  connection_id: string
  started_at: string
  finished_at: string | null
  duration_ms: number | null
  outcome: GpsSyncOutcome | null
  unit_count: number | null
  position_count: number | null
  skipped_count: number | null
  error_category: string | null
  error_message: string | null
  triggered_by: string | null
}

/**
 * The map and list read model. Carries no customer identity — who is driving is
 * asked of Rentals, separately, when an authorised person opens a panel.
 */
export type GpsFleetRow = {
  vehicle_id: string
  organization_id: string
  vehicle_make: string
  vehicle_model: string
  vehicle_plate: string
  vehicle_archived: boolean
  assignment_id: string
  assigned_at: string
  unit_id: string
  unit_external_id: string
  unit_name: string
  unit_availability: GpsUnitAvailability
  capabilities: GpsCapability[]
  connection_id: string
  connection_label: string
  provider: GpsProvider
  connection_status: GpsConnectionStatus
  observed_at: string | null
  received_at: string | null
  latitude: number | null
  longitude: number | null
  position_valid: boolean | null
  speed_kph: number | null
  heading_deg: number | null
  altitude_m: number | null
  satellites: number | null
  ignition: boolean | null
  movement: GpsMovementState | null
  odometer_km: number | null
  engine_hours: number | null
  /** What the provider says about connectivity. NULL is unknown, not offline. */
  provider_online: boolean | null
  position_freshness: GpsPositionFreshness
  sync_health: GpsSyncHealth
  position_age_seconds: number | null
  current_rental_id: string | null
  current_rental_reference: string | null
  current_rental_ends_at: string | null
  vehicle_status: VehicleStatus
}

export type GpsUnitInventoryRow = {
  id: string
  organization_id: string
  connection_id: string
  connection_label: string
  provider: GpsProvider
  external_id: string
  name: string
  device_uid: string | null
  hardware: string | null
  availability: GpsUnitAvailability
  capabilities: GpsCapability[]
  first_seen_at: string
  last_seen_at: string
  missing_since: string | null
  assignment_id: string | null
  assigned_at: string | null
  vehicle_id: string | null
  vehicle_plate: string | null
  vehicle_make: string | null
  vehicle_model: string | null
  last_position_at: string | null
  provider_online: boolean | null
}

export type GpsAttentionSignalRow = {
  signal: 'connection_unhealthy' | 'position_stale' | 'no_position' | 'device_missing'
  severity: 'info' | 'warning' | 'critical'
  vehicle_id: string | null
  vehicle_plate: string | null
  unit_id: string | null
  connection_id: string | null
  detail: string
  since: string | null
}

/** A bounded historical track, fetched through the adapter and never stored. */
export type GpsTrackPoint = {
  observedAt: string
  latitude: number
  longitude: number
  speedKph?: number
  headingDeg?: number
  altitudeM?: number
  satellites?: number
}

export type GpsTrack = {
  points: GpsTrackPoint[]
  totalPoints: number
  truncated: boolean
  from: string
  to: string
}

// -----------------------------------------------------------------------------
// SaaS Billing & Subscriptions
//
// What an agency pays US. Not a rental payment, not a deposit, not a financing
// instalment — those live in their own modules and share nothing with these.
// -----------------------------------------------------------------------------

/** Stripe's own eight subscription statuses, spelled as Stripe spells them. */
export type StripeSubscriptionStatus =
  | 'incomplete'
  | 'incomplete_expired'
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'canceled'
  | 'unpaid'
  | 'paused'

/**
 * What the product does about it — a different question from what Stripe says.
 *
 * `platform_unconfigured` is this deployment today: billing has not launched, so
 * access is normal. It is not a subscription and must never be shown as one.
 * `restricted` is unreachable: no restriction policy has been decided.
 */
export type BillingAccessState = 'platform_unconfigured' | 'normal' | 'attention' | 'restricted'

export type BillingInterval = 'day' | 'week' | 'month' | 'year'

export type StripeMode = 'test' | 'live'

export type BillingEventKind =
  | 'customer_created'
  | 'checkout_started'
  | 'checkout_completed'
  | 'subscription_activated'
  | 'subscription_updated'
  | 'plan_changed'
  | 'payment_failed'
  | 'payment_recovered'
  | 'cancellation_scheduled'
  | 'cancellation_reverted'
  | 'subscription_ended'
  | 'trial_ending'
  | 'reconciled'
  | 'anomaly_detected'

export type BillingOverviewRow = {
  access_state: BillingAccessState
  platform_configured: boolean
  stripe_configured: boolean
  catalog_configured: boolean
  mode: StripeMode | null

  has_customer: boolean
  billing_email: string | null

  subscription_id: string | null
  status: StripeSubscriptionStatus | null
  plan_key: string | null
  plan_name: string | null
  currency: string | null
  amount_minor: number | null
  billing_interval: BillingInterval | null
  interval_count: number | null
  current_period_start: string | null
  current_period_end: string | null
  cancel_scheduled: boolean
  cancel_effective_at: string | null
  canceled_at: string | null
  ended_at: string | null
  trial_end: string | null
  payment_failed_at: string | null
  latest_invoice_status: string | null
  synced_at: string | null

  pending_checkout: boolean
  pending_checkout_at: string | null

  /** Facts, not limits: nothing enforces a ceiling on either. */
  active_members: number
  active_vehicles: number
}

export type BillingPlanRow = {
  plan_key: string
  display_name: string
  description: string | null
  currency: string
  amount_minor: number
  billing_interval: BillingInterval
  interval_count: number
  entitlements: Json
  is_current: boolean
}

export type BillingHistoryRow = {
  kind: BillingEventKind
  occurred_at: string
  summary: string
  plan_key: string | null
  actor_label: string
}

// -----------------------------------------------------------------------------
// Notifications & Reminders
//
// Nothing here is a sentence. A notification is a typed `kind` plus the facts
// it is about, and the interface writes the words — so wording can change, and
// a second language can be added, without rewriting anything that was stored.
// -----------------------------------------------------------------------------

export type NotificationCategory =
  'rentals' | 'compliance' | 'financing' | 'gps' | 'team' | 'billing'

/** Operational urgency, not decoration. */
export type NotificationSeverity = 'info' | 'attention' | 'urgent'

export type NotificationKind =
  | 'rental_pickup_due'
  | 'rental_return_due'
  | 'rental_return_overdue'
  | 'rental_balance_outstanding'
  | 'vehicle_compliance_due'
  | 'vehicle_compliance_expired'
  | 'financing_due'
  | 'financing_overdue'
  | 'gps_connection_unhealthy'
  | 'gps_position_stale'
  | 'team_invitation_accepted'
  | 'team_ownership_transferred'
  | 'team_role_changed'
  | 'team_member_removed'
  | 'account_closure_requested'
  | 'account_closure_restored'
  | 'billing_subscription_activated'
  | 'billing_payment_failed'
  | 'billing_payment_recovered'
  | 'billing_cancellation_scheduled'
  | 'billing_subscription_ended'
  | 'billing_plan_changed'
  | 'billing_trial_ending'
  | 'billing_attention_required'

/** Which slice of the feed to ask for. */
export type NotificationScope = 'active' | 'unread' | 'attention' | 'all'

export type NotificationRow = {
  /**
   * The episode this row is. Deterministic and derived from the source facts,
   * so read state survives a refresh and a materially new episode — a
   * rescheduled pickup, an escalation from due to overdue — gets its own.
   */
  fingerprint: string
  kind: NotificationKind
  category: NotificationCategory
  severity: NotificationSeverity
  subject_id: string | null
  subject_label: string | null
  secondary_id: string | null
  secondary_label: string | null
  /** The business instant this is about, never when the row was generated. */
  occurred_at: string | null
  due_on: string | null
  amount_minor: number | null
  currency: string | null
  action_path: string | null
  context: Json
  read_at: string | null
  dismissed_at: string | null
  snoozed_until: string | null
  total_count: number
}

export type NotificationPreferenceRow = {
  category: NotificationCategory
  muted: boolean
  available: boolean
}

// -----------------------------------------------------------------------------
// Team, invitations & membership
//
// Nothing here carries a token. `create_team_invitation` and
// `resend_team_invitation` return one, once, and it is never stored, never
// listed, and never returned again.
// -----------------------------------------------------------------------------

export type InvitationDelivery =
  | 'pending'
  /** An email API took the message. NOT a claim that anybody received it. */
  | 'accepted_by_provider'
  | 'failed'
  /** No provider configured; an administrator took a one-time link instead. */
  | 'manual_link'
  | 'not_configured'

/** Derived from accepted_at, revoked_at and expires_at. Never stored. */
export type InvitationState = 'pending' | 'accepted' | 'expired' | 'revoked'

export type TeamEventKind =
  | 'invitation_created'
  | 'invitation_resent'
  | 'invitation_revoked'
  | 'invitation_accepted'
  | 'invitation_link_revealed'
  | 'role_changed'
  | 'member_removed'
  | 'member_left'
  | 'ownership_transferred'

export type TeamMemberRow = {
  user_id: string
  display_name: string
  email: string | null
  role: OrgRole
  joined_at: string
  job_title: string | null
  is_self: boolean
}

export type TeamInvitationRow = {
  id: string
  email: string
  role: OrgRole
  state: InvitationState
  created_at: string
  expires_at: string
  last_sent_at: string | null
  send_count: number
  delivery_state: InvitationDelivery
  delivery_detail: string | null
  invited_by_name: string
  revoke_reason: string | null
  accepted_at: string | null
  /** Null until something has actually been sent. */
  resend_available_at: string | null
  total_count: number
}

export type TeamEventRow = {
  id: string
  event: TeamEventKind
  occurred_at: string
  actor_name: string
  target_name: string
  target_email: string | null
  previous_role: OrgRole | null
  new_role: OrgRole | null
  detail: string | null
  total_count: number
}

export type TeamSeatSummaryRow = {
  active_members: number
  owners: number
  admins: number
  managers: number
  staff: number
  open_invitations: number
  owner_user_id: string | null
}

/** The one-time result of minting or rotating an invitation token. */
export type TeamInvitationIssueRow = {
  invitation_id: string | null
  token: string | null
  expires_at: string | null
  outcome: 'created' | 'reissued' | 'already_member'
}

export type TeamInvitationMessageRow = {
  organization_name: string
  email: string
  role: OrgRole
  invited_by_name: string
  expires_at: string
}

export type AcceptInvitationRow = {
  organization_id: string
  organization_name: string
  role: OrgRole
  outcome: 'joined' | 'already_member'
}

// -----------------------------------------------------------------------------
// Reports & Fleet Analytics
//
// Every money figure below is per currency, because nothing in this product
// converts between them. A row is one currency's answer; two rows are two
// answers, never a total.
// -----------------------------------------------------------------------------

/** Period flows. Revenue is rental-charge cash; deposits are reported apart from it. */
export type ReportBusinessSummaryRow = {
  currency: string
  is_default_currency: boolean
  rental_revenue_minor: number
  rental_charges_in_minor: number
  rental_refunds_out_minor: number
  deposit_in_minor: number
  deposit_out_minor: number
  operating_expense_minor: number
  operating_expense_tax_minor: number
  operating_result_minor: number
  financing_cash_paid_minor: number
  financing_principal_minor: number
  financing_cost_minor: number
  financing_unallocated_minor: number
  /** False when some payment's composition was never stated. Cost is then a floor. */
  financing_cost_complete: boolean
  /** Operating result less financing cash. A management figure, not a profit. */
  after_financing_minor: number
  rental_payment_count: number
  expense_count: number
  financing_payment_count: number
}

/** Balances as at `computed_at`. Deliberately not period-filtered. */
export type ReportPositionSummaryRow = {
  currency: string
  is_default_currency: boolean
  computed_at: string
  outstanding_minor: number
  outstanding_rental_count: number
  deposits_held_minor: number
  deposits_rental_count: number
  /** NULL where the arithmetic cannot support a figure. Never render as zero. */
  remaining_principal_minor: number | null
  principal_known_count: number
  principal_unknown_count: number
  financing_overdue_minor: number
  financing_overdue_count: number
}

export type ReportSeriesRow = {
  bucket_start: string
  rental_revenue_minor: number
  operating_expense_minor: number
  operating_result_minor: number
  financing_cash_minor: number
}

/**
 * What each vehicle earned from distance — see report_distance_revenue.
 *
 * From the charge ledger, because only the charge ledger knows what a figure
 * was FOR. An up-front estimate and its reconciliation at return are two rows
 * of one charge and are summed, never added as though they were two charges.
 */
export type ReportDistanceRevenueRow = {
  vehicle_id: string
  registration_plate: string
  make: string
  model: string
  currency: string
  pricing_model: RentalPricingModel
  distance_unit: string
  /** Net of reconciliations and reversals. */
  distance_revenue_minor: number
  /** The hire charge over the same contracts, for comparison. */
  hire_revenue_minor: number
  /** Units billed, which is not units driven when an allowance applies. */
  billed_units: number
  estimated_minor: number
  reconciled_minor: number
  upfront_contracts: number
  contracts: number
}

export type ReportFleetRow = {
  vehicle_id: string
  registration_plate: string
  make: string
  model: string
  model_year: number | null
  archived_at: string | null
  acquired_on: string | null
  currency: string
  rental_revenue_minor: number
  vehicle_expense_minor: number
  rental_expense_minor: number
  direct_expense_minor: number
  operating_contribution_minor: number
  currency_conflict: boolean
  financing_cash_minor: number
  financing_cost_minor: number
  financing_cost_complete: boolean
  after_financing_minor: number
  hires_started: number
  hires_completed: number
  rented_days: number
  in_service_days: number
  /** NULL when the vehicle was not in service at all during the window. */
  utilisation_bps: number | null
  distance_units: number
  expense_count: number
  outstanding_minor: number
}

export type ReportUtilisationRow = {
  bucket_start: string
  vehicle_days_available: number
  vehicle_days_rented: number
  hires_started: number
  utilisation_bps: number | null
}

export type ReportExpenseDimension = 'category' | 'vendor' | 'allocation'

export type ReportExpenseRow = {
  dimension_id: string | null
  dimension_key: string | null
  dimension_label: string
  dimension_archived: boolean
  currency: string
  gross_minor: number
  tax_minor: number
  net_minor: number
  expense_count: number
  last_incurred_on: string | null
}

export type ReportRentalOperationsRow = {
  created: number
  confirmed: number
  started: number
  picked_up: number
  returned: number
  completed: number
  cancelled: number
  returned_late: number
  active_now: number
  reserved_now: number
  avg_billable_days: number | null
  avg_actual_hours: number | null
  extensions: number
  cancellation_bps: number | null
}

export type ReportRentalValueRow = {
  currency: string
  completed_count: number
  completed_total_minor: number
  avg_completed_value_minor: number | null
  avg_daily_value_minor: number | null
  revenue_minor: number
}

export type ReportCustomerCohortRow = {
  renters_in_period: number
  first_time_renters: number
  returning_renters: number
  repeat_rate_bps: number | null
  rentals_in_period: number
  rentals_per_renter: number | null
  customers_total: number
}

/** A reporting projection: a name and money, never a contact detail. */
export type ReportCustomerBalanceRow = {
  customer_id: string
  display_name: string
  customer_type: CustomerType
  archived_at: string | null
  currency: string
  rental_count: number
  charged_minor: number
  paid_minor: number
  outstanding_minor: number
  deposits_held_minor: number
  last_rental_starts_at: string | null
  total_rows: number
}

export type ReportCustomerRevenueRow = {
  customer_id: string
  display_name: string
  customer_type: CustomerType
  currency: string
  rental_count: number
  revenue_minor: number
}

export type ReportFinancingRow = {
  agreement_id: string
  reference: string | null
  vehicle_id: string
  registration_plate: string
  vehicle_archived: boolean
  lender_id: string
  lender_name: string
  agreement_type: FinancingAgreementType
  mode: FinancingMode
  currency: string
  cash_paid_minor: number
  principal_paid_minor: number
  financing_cost_minor: number
  unallocated_minor: number
  cost_complete: boolean
  remaining_principal_minor: number | null
  principal_known: boolean
  overdue_minor: number
  overdue_count: number
  next_due_on: string | null
  next_due_minor: number | null
}

/** A stamped snapshot. This deployment has no scheduler, so there is no history. */
export type ReportGpsCoverageRow = {
  computed_at: string
  fresh_minutes: number
  stale_minutes: number
  vehicles_total: number
  vehicles_tracked: number
  vehicles_untracked: number
  positions_fresh: number
  positions_stale: number
  positions_very_stale: number
  positions_future: number
  positions_unknown: number
  link_online: number
  link_offline: number
  /** The provider said nothing. Not the same as offline. */
  link_unreported: number
  devices_total: number
  devices_assigned: number
  devices_spare: number
  devices_missing: number
  connections_total: number
  connections_healthy: number
  last_sync_success_at: string | null
}

export type ReportComplianceRow = {
  document_kind: 'insurance' | 'inspection' | 'registration'
  lead_days: number
  expired: number
  due_soon: number
  valid: number
  /** No date on file. A data gap, counted apart from a breach. */
  unrecorded: number
}

export type OrganizationOverviewRow = {
  currency: string
  time_zone: string
  fleet_total: number
  fleet_available: number
  fleet_rented: number
  fleet_reserved: number
  fleet_maintenance: number
  fleet_unavailable: number
  customers_total: number
  rentals_total: number
  rentals_active: number
  rentals_upcoming: number
  rentals_completed_in_period: number
  revenue_minor: number
  expenses_minor: number
  profit_minor: number
  outstanding_minor: number
  deposits_held_minor: number
  excluded_currency_records: number
}

export type FinancialSeriesRow = {
  bucket_start: string
  revenue_minor: number
  expenses_minor: number
}

/** Columns a client may set on insert; the rest are defaulted or generated. */
type Insertable<Row, Required extends keyof Row, Omitted extends keyof Row = never> = Pick<
  Row,
  Required
> &
  Partial<Omit<Row, Required | Omitted>>

/** Columns a client may change; identity, provenance and generated columns are frozen by triggers. */
type Updatable<Row, Frozen extends keyof Row> = Partial<Omit<Row, Frozen>>

type ManagedColumns = 'created_at' | 'updated_at'
/** Service-role only: the browser can neither insert nor update these. */
type OrganizationVehicleLimitColumns =
  'vehicle_limit_override' | 'vehicle_limit_override_set_by' | 'vehicle_limit_override_set_at'
/** The database refuses a browser write to these; keeping them out of Insert/Update says so in types. */
type ClosureColumns =
  | 'closure_requested_at'
  | 'closure_requested_by'
  | 'closure_purge_after'
  | 'purge_started_at'
  | 'closed_at'

/**
 * The argument sets `public.convert_booking_lead` actually has.
 *
 * W2-F. 20270107100000 creates THREE separate functions, and PostgREST picks
 * between them by the set of argument names in the request body. Only one of
 * them carries a default (`p_customer_overrides`, on the two-argument form),
 * so an argument set that merely looks plausible matches nothing and returns
 * PGRST202 -- "could not find the function in the schema cache" -- in front of
 * a member of staff holding a booking request.
 *
 * Verified against a replay of all 233 migrations: of the sixteen combinations
 * a single all-optional interface would admit, exactly these four resolve.
 * `{p_lead_id, p_base_tax_ids}`, `{p_lead_id, p_existing_customer_id}`,
 * `{p_lead_id, p_customer_overrides, p_existing_customer_id}` and the
 * four-argument set that drops `p_restricted_approval_reason` all fail. A flat
 * optional shape is what hid that, so the overloads are spelled out instead,
 * with `?: never` members so an argument object assembled elsewhere is
 * rejected too and not only a fresh literal.
 */
export type ConvertBookingLeadArgs =
  | {
      p_lead_id: string
      p_customer_overrides?: Json
      p_base_tax_ids?: never
      p_existing_customer_id?: never
      p_restricted_approval_reason?: never
    }
  | {
      p_lead_id: string
      p_customer_overrides: Json
      p_base_tax_ids: string[] | null
      p_existing_customer_id?: never
      p_restricted_approval_reason?: never
    }
  | {
      p_lead_id: string
      p_customer_overrides: Json
      p_base_tax_ids: string[] | null
      p_existing_customer_id: string | null
      p_restricted_approval_reason: string | null
    }

/**
 * The booking lead telephone identity, writable only by the service role.
 * `booking_leads_phone_identity_write_guard` (20270106150000) raises 42501 on
 * any other role's attempt, so neither Insert nor Update may offer them.
 */
type BookingLeadPhoneIdentityColumns = 'phone_country_code' | 'phone_e164'

type GeneratedRentalColumns =
  'balance_due_minor' | 'payment_status' | 'amount_paid_minor' | 'customer_obligation_credit_minor'

/**
 * The recorded protection decision and its provenance.
 *
 * 20270123100000 added these columns after 20261118100000 enumerated the
 * rental columns `authenticated` may update, so no client write privilege
 * reaches them, and a trigger refuses the write even if a later migration
 * re-runs that grant. They follow the protection recorded on the rental, or
 * public.rental_record_protection_decision. A type that offered them would be
 * describing a write that cannot happen.
 */
type ProtectionDecisionColumns =
  | 'protection_decision'
  | 'protection_decision_at'
  | 'protection_decision_by'
  | 'protection_package_id'
  | 'protection_terms'

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow
        Insert: Insertable<ProfileRow, 'id', ManagedColumns>
        Update: Updatable<ProfileRow, 'id' | ManagedColumns>
        Relationships: []
      }
      organizations: {
        Row: OrganizationRow
        Insert: Insertable<
          OrganizationRow,
          'name' | 'slug',
          'id' | OrganizationVehicleLimitColumns | ManagedColumns | ClosureColumns
        >
        Update: Updatable<
          OrganizationRow,
          | 'id'
          | 'slug'
          | 'created_by'
          | OrganizationVehicleLimitColumns
          | ManagedColumns
          | ClosureColumns
        >
        Relationships: []
      }
      plan_vehicle_limits: {
        Row: PlanVehicleLimitRow
        Insert: never
        Update: never
        Relationships: []
      }
      organization_members: {
        Row: OrganizationMemberRow
        Insert: Insertable<
          OrganizationMemberRow,
          'organization_id' | 'user_id',
          'id' | ManagedColumns
        >
        Update: Updatable<
          OrganizationMemberRow,
          'id' | 'organization_id' | 'user_id' | ManagedColumns
        >
        Relationships: []
      }
      organization_settings: {
        Row: OrganizationSettingsRow
        Insert: Insertable<OrganizationSettingsRow, 'organization_id', ManagedColumns>
        Update: Updatable<OrganizationSettingsRow, 'organization_id' | ManagedColumns>
        Relationships: []
      }
      vehicles: {
        Row: VehicleRow
        Insert: Insertable<
          VehicleRow,
          'organization_id' | 'make' | 'model' | 'registration_plate' | 'currency',
          'id' | ManagedColumns
        >
        Update: Updatable<VehicleRow, 'id' | 'organization_id' | 'created_by' | ManagedColumns>
        Relationships: []
      }
      vehicle_documents: {
        Row: VehicleDocumentRow
        Insert: Insertable<
          VehicleDocumentRow,
          'organization_id' | 'vehicle_id' | 'document_type',
          'id' | ManagedColumns
        >
        Update: Updatable<
          VehicleDocumentRow,
          'id' | 'organization_id' | 'created_by' | ManagedColumns
        >
        Relationships: []
      }
      customer_documents: {
        Row: CustomerDocumentRow
        Insert: Insertable<
          CustomerDocumentRow,
          'organization_id' | 'customer_id' | 'document_type' | 'document_number',
          'id' | 'document_number_normalized' | 'document_number_masked' | ManagedColumns
        >
        Update: Updatable<
          CustomerDocumentRow,
          | 'id'
          | 'organization_id'
          | 'customer_id'
          | 'document_number_normalized'
          | 'document_number_masked'
          | 'created_by'
          | ManagedColumns
        >
        Relationships: []
      }
      vehicle_images: {
        Row: VehicleImageRow
        Insert: Insertable<
          VehicleImageRow,
          'organization_id' | 'vehicle_id' | 'storage_path' | 'content_type' | 'byte_size',
          'id' | ManagedColumns
        >
        Update: Updatable<
          VehicleImageRow,
          'id' | 'organization_id' | 'vehicle_id' | 'storage_path' | 'uploaded_by' | ManagedColumns
        >
        Relationships: []
      }
      customers: {
        Row: CustomerRow
        Insert: Insertable<
          CustomerRow,
          'organization_id',
          'id' | 'display_name' | 'phone_normalized' | 'email_normalized' | ManagedColumns
        >
        Update: Updatable<
          CustomerRow,
          | 'id'
          | 'organization_id'
          | 'display_name'
          | 'phone_normalized'
          | 'email_normalized'
          | 'eligibility_state'
          | 'created_by'
          | ManagedColumns
        >
        Relationships: []
      }
      customer_eligibility_commitment_approvals: {
        Row: CustomerEligibilityApprovalRow
        // Approval creation and consumption are owned by restricted RPCs.
        Insert: never
        Update: never
        Relationships: []
      }
      customer_eligibility_events: {
        Row: CustomerEligibilityEventRow
        // Append-only. Written only by the eligibility RPCs, never by a client.
        Insert: never
        Update: never
        Relationships: []
      }
      rental_protection_decision_events: {
        Row: RentalProtectionDecisionEventRow
        // Append-only, and enforced by a trigger as well as by the grants: a
        // financial correction may move the decision but never rewrite it.
        Insert: never
        Update: never
        Relationships: []
      }
      customer_identity_decisions: {
        Row: CustomerIdentityDecisionRow
        // Written only by the identity RPCs, which re-verify the match first.
        Insert: never
        Update: never
        Relationships: []
      }
      customer_import_sessions: {
        Row: CustomerImportSessionRow
        // Opened and closed through RPCs so the authorization is attributable.
        Insert: never
        Update: never
        Relationships: []
      }
      rentals: {
        Row: RentalRow
        Insert: Insertable<
          RentalRow,
          'organization_id' | 'vehicle_id' | 'customer_id' | 'starts_at' | 'ends_at' | 'currency',
          | 'id'
          | 'reference'
          | 'distance_billing'
          | 'tax_contract_v2'
          | 'tax_default_ids'
          | GeneratedRentalColumns
          | ProtectionDecisionColumns
          | ManagedColumns
        >
        // `distance_billing` is decided by the database when the rental is
        // created and frozen afterwards: `authenticated` holds UPDATE on the
        // rental's columns one at a time and that one is not among them, so a
        // type that offered it would be describing a write that cannot happen.
        // The protection decision columns are outside that grant for the same
        // reason, and are additionally refused by a trigger.
        Update: Updatable<
          RentalRow,
          | 'id'
          | 'organization_id'
          | ProtectionDecisionColumns
          | 'reference'
          | 'created_by'
          | 'distance_billing'
          | 'tax_contract_v2'
          | 'tax_default_ids'
          | GeneratedRentalColumns
          | ManagedColumns
        >
        Relationships: []
      }
      booking_leads: {
        Row: BookingLeadRow
        Insert: Insertable<
          BookingLeadRow,
          | 'organization_id'
          | 'vehicle_id'
          | 'starts_at'
          | 'ends_at'
          | 'full_name'
          | 'email'
          | 'currency'
          | 'daily_rate_minor'
          | 'billable_days'
          | 'quoted_total_minor',
          // The phone identity pair is refused on INSERT by
          // `booking_leads_phone_identity_write_guard` for every role but
          // `postgres`/`service_role`, so it is not offered here at all.
          'id' | 'reference' | 'status' | BookingLeadPhoneIdentityColumns | ManagedColumns
        >
        // Staff work the queue; the conversion function writes the two
        // pointers. Nothing a client sends may restate what the renter asked
        // for or what they were quoted.
        Update: Updatable<
          BookingLeadRow,
          | 'id'
          | 'organization_id'
          | 'vehicle_id'
          | 'reference'
          | 'starts_at'
          | 'ends_at'
          | 'full_name'
          | 'email'
          | 'phone'
          | 'note'
          | 'currency'
          | 'daily_rate_minor'
          | 'pricing_model'
          | 'base_charge_minor'
          | 'distance_rate_minor'
          | 'included_distance'
          | 'distance_unit'
          | 'estimated_distance'
          | 'billable_days'
          | 'quoted_total_minor'
          | BookingLeadPhoneIdentityColumns
          | ManagedColumns
        >
        Relationships: []
      }
      rental_line_items: {
        Row: RentalLineItemRow
        Insert: Insertable<
          RentalLineItemRow,
          'organization_id' | 'rental_id' | 'description' | 'amount_minor',
          | 'id'
          | 'currency'
          | 'distance_role'
          | 'tax_selection_recorded'
          | 'revision_no'
          | ManagedColumns
        >
        // A distance line is written by the posting functions and by nothing
        // else — the guard refuses one from any other writer — so the role is
        // not offered to a client that could not post the line anyway.
        // `revision_no` is the trigger's to keep -- but only on UPDATE.
        // `app.bump_rental_line_item_revision` fires BEFORE UPDATE
        // (20261128120000:78), so it would NOT overwrite a value supplied on an
        // insert. Leaving it out of Insert is therefore the only thing keeping
        // a client-chosen revision out, which is why it is left out rather than
        // merely frozen. The browser holds no insert grant on this table in any
        // case. (An earlier version of this comment said an inserted value
        // would be overwritten. It would not.)
        Update: Updatable<
          RentalLineItemRow,
          | 'id'
          | 'organization_id'
          | 'rental_id'
          | 'currency'
          | 'created_by'
          | 'distance_role'
          | 'tax_selection_recorded'
          | 'revision_no'
          | ManagedColumns
        >
        Relationships: []
      }
      rental_deposit_releases: {
        Row: RentalDepositReleaseRow
        // Written only by the authorized deposit functions. No browser role
        // holds insert, update or delete on this table.
        Insert: never
        Update: never
        Relationships: []
      }
      rental_pricing_amendments: {
        Row: RentalPricingAmendmentRow
        // Written only by app.record_rental_pricing_amendment. No browser role
        // holds insert, update or delete on this table.
        Insert: never
        Update: never
        Relationships: []
      }
      payment_allocations: {
        Row: PaymentAllocationRow
        // No `updated_at` on this table, so ManagedColumns does not apply:
        // a row that can never be updated has nothing to stamp.
        Insert: Insertable<
          PaymentAllocationRow,
          'organization_id' | 'payment_id' | 'invoice_id' | 'amount_minor' | 'currency',
          | 'id'
          | 'created_at'
          | 'created_by'
          | 'reverses_allocation_id'
          | 'reversal_reason'
          | 'idempotency_key'
        >
        // There is no update path: a trigger refuses every one. The type says
        // so rather than describing a shape the database will not accept.
        Update: never
        Relationships: []
      }
      rental_invoices: {
        Row: RentalInvoiceRow
        Insert: Insertable<
          RentalInvoiceRow,
          'organization_id' | 'rental_id' | 'version' | 'currency',
          'id' | ManagedColumns
        >
        // Everything that identifies an issued document is restored by a
        // trigger on update; only the void fields are meant to be written.
        Update: Updatable<
          RentalInvoiceRow,
          | 'id'
          | 'organization_id'
          | 'rental_id'
          | 'kind'
          | 'version'
          | 'document_number'
          | 'snapshot'
          | 'issue_idempotency_key'
          | 'issued_at'
          | 'issued_by'
          | ManagedColumns
        >
        Relationships: []
      }
      rental_contracts: {
        Row: RentalContractRow
        Insert: Insertable<
          RentalContractRow,
          'organization_id' | 'rental_id' | 'version' | 'contract_number' | 'snapshot',
          'id' | ManagedColumns
        >
        // Everything identifying the document is restored by a trigger on
        // update; only signature and PDF metadata are meant to be written here.
        Update: Updatable<
          RentalContractRow,
          | 'id'
          | 'organization_id'
          | 'rental_id'
          | 'version'
          | 'contract_number'
          | 'snapshot'
          | 'terms_version'
          | 'issued_at'
          | 'issued_by'
          | ManagedColumns
        >
        Relationships: []
      }
      rental_condition_photos: {
        Row: RentalConditionPhotoRow
        Insert: Insertable<
          RentalConditionPhotoRow,
          'organization_id' | 'rental_id' | 'phase' | 'storage_path' | 'content_type' | 'byte_size',
          'id' | 'uploaded_at'
        >
        Update: never
        Relationships: []
      }
      rental_drivers: {
        Row: RentalDriverRow
        Insert: Insertable<
          RentalDriverRow,
          'organization_id' | 'rental_id' | 'customer_id',
          'id' | ManagedColumns
        >
        Update: Updatable<RentalDriverRow, 'id' | 'organization_id' | 'rental_id' | ManagedColumns>
        Relationships: []
      }
      payments: {
        Row: PaymentRow
        Insert: Insertable<
          PaymentRow,
          'organization_id' | 'amount_minor' | 'currency',
          'id' | 'deposit_transfer_id' | 'settles_line_item_id' | ManagedColumns
        >
        Update: Updatable<
          PaymentRow,
          | 'id'
          | 'organization_id'
          | 'recorded_by'
          | 'deposit_transfer_id'
          | 'settles_line_item_id'
          | ManagedColumns
        >
        Relationships: []
      }
      expenses: {
        Row: ExpenseRow
        Insert: Insertable<
          ExpenseRow,
          | 'organization_id'
          | 'category_id'
          | 'allocation'
          | 'amount_minor'
          | 'currency'
          | 'incurred_on',
          'id' | ManagedColumns
        >
        Update: Updatable<
          ExpenseRow,
          | 'id'
          | 'organization_id'
          | 'created_by'
          | 'voided_at'
          | 'voided_by'
          | 'financing_plan_id'
          | ManagedColumns
        >
        Relationships: []
      }
      /**
       * Read-only to the client. Every write goes through `vehicle_dispose`
       * or `vehicle_disposal_reverse`, which check the role and the vehicle's
       * commitments; there is no insert or update policy on the table.
       */
      vehicle_disposals: {
        Row: VehicleDisposalRow
        Insert: never
        Update: never
        Relationships: []
      }
      /**
       * Read-only to the client. The one write path is
       * `record_operational_event`, which shapes everything it stores.
       */
      operational_events: {
        Row: OperationalEventRow
        Insert: never
        Update: never
        Relationships: []
      }
      retired_setting_audit: {
        Row: RetiredSettingAuditRow
        Insert: never
        Update: never
        Relationships: []
      }
      incidents: {
        Row: IncidentRow
        Insert: Insertable<
          IncidentRow,
          'organization_id' | 'vehicle_id' | 'description',
          'id' | 'reference' | 'reported_by' | ManagedColumns
        >
        Update: Updatable<
          IncidentRow,
          | 'id'
          | 'organization_id'
          | 'vehicle_id'
          | 'rental_id'
          | 'customer_id'
          | 'reference'
          | 'reported_by'
          | ManagedColumns
        >
        Relationships: []
      }
      incident_attachments: {
        Row: IncidentAttachmentRow
        Insert: Insertable<
          IncidentAttachmentRow,
          | 'organization_id'
          | 'incident_id'
          | 'kind'
          | 'storage_path'
          | 'file_name'
          | 'content_type'
          | 'byte_size'
          | 'uploaded_by',
          'id' | 'created_at'
        >
        Update: never
        Relationships: []
      }
      expense_categories: {
        Row: ExpenseCategoryRow
        Insert: Insertable<ExpenseCategoryRow, 'organization_id' | 'name', 'id' | ManagedColumns>
        Update: Updatable<ExpenseCategoryRow, 'id' | 'organization_id' | ManagedColumns>
        Relationships: []
      }
      expense_vendors: {
        Row: ExpenseVendorRow
        Insert: Insertable<
          ExpenseVendorRow,
          'organization_id' | 'name',
          'id' | 'name_normalized' | ManagedColumns
        >
        Update: Updatable<
          ExpenseVendorRow,
          'id' | 'organization_id' | 'name_normalized' | 'created_by' | ManagedColumns
        >
        Relationships: []
      }
      expense_change_events: {
        Row: ExpenseChangeEventRow
        // Written only by app.record_expense_change(); there is no grant for it.
        Insert: never
        Update: never
        Relationships: []
      }
      expense_attachments: {
        Row: ExpenseAttachmentRow
        Insert: Insertable<
          ExpenseAttachmentRow,
          | 'organization_id'
          | 'expense_id'
          | 'storage_path'
          | 'file_name'
          | 'content_type'
          | 'byte_size',
          'id' | 'uploaded_at'
        >
        Update: never
        Relationships: []
      }
      financing_agreements: {
        Row: FinancingAgreementRow
        Insert: Insertable<
          FinancingAgreementRow,
          | 'organization_id'
          | 'vehicle_id'
          | 'lender_id'
          | 'currency'
          | 'starts_on'
          | 'schedule_anchor_day',
          'id' | ManagedColumns
        >
        Update: Updatable<
          FinancingAgreementRow,
          'id' | 'organization_id' | 'created_by' | ManagedColumns
        >
        Relationships: []
      }
      lenders: {
        Row: LenderRow
        Insert: Insertable<
          LenderRow,
          'organization_id' | 'name',
          'id' | 'name_normalized' | ManagedColumns
        >
        Update: Updatable<
          LenderRow,
          'id' | 'organization_id' | 'name_normalized' | 'created_by' | ManagedColumns
        >
        Relationships: []
      }
      financing_installments: {
        Row: FinancingInstallmentRow
        // Written only by financing_generate_schedule(); the application reads.
        Insert: never
        Update: never
        Relationships: []
      }
      financing_payments: {
        Row: FinancingPaymentRow
        Insert: Insertable<
          FinancingPaymentRow,
          'organization_id' | 'agreement_id' | 'paid_on' | 'currency' | 'amount_minor',
          'id' | ManagedColumns
        >
        Update: Updatable<
          FinancingPaymentRow,
          'id' | 'organization_id' | 'agreement_id' | 'recorded_by' | ManagedColumns
        >
        Relationships: []
      }
      financing_documents: {
        Row: FinancingDocumentRow
        Insert: Insertable<
          FinancingDocumentRow,
          | 'organization_id'
          | 'agreement_id'
          | 'storage_path'
          | 'file_name'
          | 'content_type'
          | 'byte_size',
          'id' | 'uploaded_at'
        >
        Update: never
        Relationships: []
      }
      gps_provider_connections: {
        Row: GpsProviderConnectionRow
        // Created and updated only by the trusted server-side integration.
        Insert: never
        Update: never
        Relationships: []
      }
      gps_units: {
        Row: GpsUnitRow
        Insert: never
        Update: never
        Relationships: []
      }
      gps_unit_assignments: {
        Row: GpsUnitAssignmentRow
        Insert: Insertable<GpsUnitAssignmentRow, 'organization_id' | 'vehicle_id' | 'unit_id', 'id'>
        Update: Updatable<GpsUnitAssignmentRow, 'id' | 'organization_id' | 'vehicle_id' | 'unit_id'>
        Relationships: []
      }
      gps_positions: {
        Row: GpsPositionRow
        // A position is evidence, not an assertion: only trusted server-side
        // code may write one.
        Insert: never
        Update: never
        Relationships: []
      }
      gps_sync_runs: {
        Row: GpsSyncRunRow
        Insert: never
        Update: never
        Relationships: []
      }
      financing_change_events: {
        Row: FinancingChangeEventRow
        // Written only by a trigger; there is no grant for anything else.
        Insert: never
        Update: never
        Relationships: []
      }
      /*
       * `notifications` was removed in 20260822100000. Its replacement is not a
       * table a client reads: conditions are derived on every call and personal
       * state is reached only through typed functions, so there is nothing here
       * to declare.
       */
    }
    Views: {
      vehicle_fleet: {
        Row: VehicleFleetRow
        Relationships: []
      }
      customer_directory: {
        Row: CustomerDirectoryRow
        Relationships: []
      }
      customer_payment_ledger: {
        Row: CustomerPaymentLedgerRow
        Relationships: []
      }
      rental_board: {
        Row: RentalBoardRow
        Relationships: []
      }
      customer_rental_obligation: {
        Row: CustomerRentalObligationRow
        Relationships: []
      }
      rental_board_deposits: {
        Row: RentalBoardDepositsRow
        Relationships: []
      }
      /*
       * Every column of `rental_line_items` plus the one derived figure.
       *
       * That is a claim about the view, not a restatement of the table. From
       * 20261201100000 to 20270120110000 it was false: the view was created as
       * `select l.*`, PostgreSQL froze the star at creation, and the two
       * columns added to the table afterwards — `distance_role` and
       * `tax_selection_recorded` — never reached a reader of this projection.
       * The intersection below said otherwise and the compiler believed it.
       * 20270120110000 names the columns, and
       * supabase/tests/rental-line-item-deposits-contract.test.ts holds the
       * two lists against each other on a replayed schema.
       */
      rental_line_item_deposits: {
        Row: RentalLineItemRow & { deposit_applied_minor: number }
        Relationships: []
      }
      rental_schedule: {
        Row: RentalScheduleRow
        Relationships: []
      }
      expense_ledger: {
        Row: ExpenseLedgerRow
        Relationships: []
      }
      financing_agreement_overview: {
        Row: FinancingAgreementOverviewRow
        Relationships: []
      }
      financing_installment_status: {
        Row: FinancingInstallmentStatusRow
        Relationships: []
      }
      gps_fleet: {
        Row: GpsFleetRow
        Relationships: []
      }
      gps_unit_inventory: {
        Row: GpsUnitInventoryRow
        Relationships: []
      }
      payment_ledger: {
        Row: PaymentLedgerRow
        Relationships: []
      }
      customer_message_log: {
        Row: CustomerMessageLogRow
        Relationships: []
      }
      allocation_ledger: {
        Row: AllocationLedgerRow
        Relationships: []
      }
      outstanding_balances: {
        Row: OutstandingBalanceRow
        Relationships: []
      }
      invoice_ledger: {
        Row: InvoiceLedgerRow
        Relationships: []
      }
    }
    Functions: {
      payment_allocate: {
        Args: {
          p_payment_id: string
          p_invoice_id: string
          p_amount_minor: number
          p_idempotency_key: string | null
        }
        Returns: PaymentAllocationRow
      }
      payment_allocation_reverse: {
        Args: { p_allocation_id: string; p_reason: string }
        Returns: PaymentAllocationRow
      }
      payment_reconciliation: {
        Args: { p_payment_id: string }
        Returns: PaymentReconciliationRow[]
      }
      invoice_allocations: {
        Args: { p_invoice_id: string }
        Returns: PaymentAllocationRow[]
      }
      rental_invoice_draft: {
        Args: { p_rental_id: string }
        Returns: RentalInvoiceRow
      }
      rental_invoice_issue: {
        Args: { p_rental_id: string; p_idempotency_key: string | null }
        Returns: RentalInvoiceRow
      }
      rental_invoice_void: {
        Args: { p_invoice_id: string; p_reason: string }
        Returns: RentalInvoiceRow
      }
      rental_credit_allocate: {
        Args: {
          p_invoice_id: string
          p_lines: Json
          p_previous_minor: number | null
          p_reason: string | null
          p_key: string | null
        }
        Returns: Json
      }
      rental_credit_note_issue: {
        Args: {
          p_invoice_id: string
          p_reason: string
          p_amount_minor: number | null
          p_idempotency_key: string | null
        }
        Returns: RentalInvoiceRow
      }
      rental_invoice_detail: {
        Args: { p_invoice_id: string }
        Returns: RentalInvoiceDetailRow[]
      }
      incident_cost: {
        Args: { p_incident_id: string }
        Returns: IncidentCostRow[]
      }
      rental_invoice_position: {
        Args: { p_rental_id: string }
        Returns: RentalInvoicePositionRow[]
      }
      rental_invoice_reissue: {
        Args: { p_rental_id: string; p_reason: string; p_idempotency_key: string | null }
        Returns: RentalInvoiceRow
      }
      rental_invoice_reissue_preview: {
        Args: { p_rental_id: string }
        Returns: Json
      }
      rental_invoice_reissue_confirm: {
        Args: {
          p_rental_id: string
          p_reason: string
          p_idempotency_key: string | null
          p_quote_id: string
        }
        Returns: RentalInvoiceRow
      }
      rental_extension_preview: {
        Args: {
          p_rental_id: string
          p_new_ends_at: string
          p_charge_minor: number
          p_description: string
        }
        Returns: Json
      }
      rental_extension_confirm: {
        Args: { p_quote_id: string }
        Returns: RentalRow
      }
      rental_early_handover_preview: {
        Args: {
          p_rental_id: string
          p_handover_at: string
          p_reprice: boolean
          p_odometer: number
          p_fuel_percent: number | null
          p_notes: string | null
          p_issue_agreement: boolean
          p_base_daily_rate_minor: number | null
        }
        Returns: Json
      }
      rental_early_handover_confirm: {
        Args: { p_quote_id: string }
        Returns: RentalRow
      }
      assignment_feature_eligibility: {
        Args: { p_organization_id: string }
        Returns: AssignmentFeatureEligibilityRow[]
      }
      set_assignment_feature_enabled: {
        Args: { p_organization_id: string; p_enabled: boolean }
        Returns: undefined
      }
      organization_request_closure: {
        Args: { p_organization_id: string }
        Returns: OrganizationRow
      }
      incident_create: {
        Args: {
          p_organization_id: string
          p_vehicle_id: string
          p_rental_id?: string | null
          p_incident_type?: IncidentType
          p_occurred_at?: string
          p_location?: string | null
          p_description?: string
          p_responsibility?: IncidentResponsibility
          p_towing_provider?: string | null
          p_towing_reference?: string | null
          p_insurance_provider?: string | null
          p_insurance_claim_reference?: string | null
        }
        Returns: IncidentRow
      }
      incident_update: {
        Args: {
          p_incident_id: string
          p_incident_type: IncidentType
          p_occurred_at: string
          p_location: string | null
          p_description: string
          p_responsibility: IncidentResponsibility
          p_towing_provider: string | null
          p_towing_reference: string | null
          p_insurance_provider: string | null
          p_insurance_claim_reference: string | null
          p_status: IncidentStatus
        }
        Returns: IncidentRow
      }
      incident_resolve: {
        Args: { p_incident_id: string; p_resolution_notes: string | null }
        Returns: IncidentRow
      }
      organization_restore: {
        Args: { p_organization_id: string }
        Returns: OrganizationRow
      }
      create_organization: {
        Args: {
          p_name: string
          p_country?: string | null
          p_currency?: string | null
          p_time_zone?: string | null
          p_locale?: string | null
        }
        Returns: OrganizationRow
      }
      organization_overview: {
        Args: { p_organization_id: string; p_from: string; p_to: string }
        Returns: OrganizationOverviewRow[]
      }
      organization_financial_series: {
        Args: {
          p_organization_id: string
          p_from: string
          p_to: string
          p_granularity?: 'day' | 'week' | 'month'
        }
        Returns: FinancialSeriesRow[]
      }
      is_valid_time_zone: {
        Args: { p_time_zone: string }
        Returns: boolean
      }
      fleet_status_counts: {
        Args: { p_organization_id: string }
        Returns: FleetStatusCountsRow[]
      }
      vehicle_limit_status: {
        Args: { p_organization_id: string }
        Returns: VehicleLimitStatusRow[]
      }
      /** Creates one commercial category. Manager and above. */
      vehicle_category_create: {
        Args: {
          p_organization_id: string
          p_name: string
          p_code?: string | null
          p_description?: string | null
          p_display_order?: number | null
          p_image_path?: string | null
        }
        Returns: VehicleCategoryRow
      }
      vehicle_category_update: {
        Args: {
          p_category_id: string
          p_name: string
          p_code?: string | null
          p_description?: string | null
          p_display_order?: number | null
          p_image_path?: string | null
        }
        Returns: VehicleCategoryRow
      }
      /**
       * RD-2. Sets or clears a category's security deposit policy.
       * `p_deposit_minor: null` clears the override and restores inheritance;
       * `0` is an explicit "no deposit required at this level".
       */
      vehicle_category_set_deposit: {
        Args: { p_category_id: string; p_deposit_minor: number | null }
        Returns: VehicleCategoryRow
      }
      /** RD-2. The same, for one vehicle. */
      vehicle_set_deposit: {
        Args: { p_vehicle_id: string; p_deposit_minor: number | null }
        Returns: VehicleRow
      }
      /**
       * RD-2. The deposit this vehicle would require today and which level
       * decided it, resolved by the database so a browser cannot assert one.
       */
      rental_resolve_deposit_requirement: {
        Args: { p_vehicle_id: string }
        Returns: DepositPolicyResolutionRow[]
      }
      /**
       * RD-UAT-005-01. What this vehicle requires today, beside what it would
       * require if its own override were cleared -- which is the figure the
       * editor names when it offers to clear one. A vehicle cannot inherit
       * from itself.
       */
      vehicle_deposit_policy: {
        Args: { p_vehicle_id: string }
        Returns: VehicleDepositPolicyRow[]
      }
      /** Retires a category. Refused while any vehicle still carries it. */
      vehicle_category_archive: {
        Args: { p_category_id: string }
        Returns: VehicleCategoryRow
      }
      vehicle_category_restore: {
        Args: { p_category_id: string }
        Returns: VehicleCategoryRow
      }
      vehicle_category_list: {
        Args: { p_organization_id: string; p_include_archived?: boolean }
        Returns: VehicleCategoryListRow[]
      }
      /**
       * Assigns one category to one or many vehicles, or null for
       * Uncategorized. Writes the assignment and nothing else — no rate, no
       * allowance, no deposit, and no existing rental. Returns how many
       * vehicles actually moved.
       */
      vehicle_set_category: {
        Args: { p_vehicle_ids: string[]; p_category_id: string | null }
        Returns: number
      }
      fleet_composition_by_category: {
        Args: { p_organization_id: string }
        Returns: FleetCompositionRow[]
      }
      vehicles_import_batch: {
        Args: { p_organization_id: string; p_rows: Json }
        Returns: Vehicle[]
      }
      vehicle_usage: {
        Args: { p_vehicle_id: string }
        Returns: VehicleUsageRow[]
      }
      customer_rental_summary: {
        Args: { p_customer_id: string }
        Returns: CustomerRentalSummaryRow[]
      }
      customer_active_rental_returned_at: {
        Args: { p_customer_id: string }
        Returns: string | null
      }
      customer_last_returned_at: {
        Args: { p_customer_id: string }
        Returns: string | null
      }
      customer_financial_summary: {
        Args: { p_customer_id: string }
        Returns: CustomerFinancialSummaryRow[]
      }
      customer_usage: {
        Args: { p_customer_id: string }
        Returns: CustomerUsageRow[]
      }
      customer_account_balance: {
        Args: { p_customer_id: string }
        Returns: CustomerAccountBalanceRow[]
      }
      customer_eligibility_transition: {
        Args: {
          p_customer_id: string
          p_new_state: CustomerEligibilityState
          p_reason_category: string
          p_reason: string
          p_confidential_explanation?: string | null
          p_related_rental_id?: string | null
          p_related_incident_id?: string | null
          p_review_on?: string | null
        }
        Returns: CustomerRow
      }
      customer_eligibility_reinstate: {
        Args: {
          p_customer_id: string
          p_reason_category: string
          p_reason: string
          p_confidential_explanation?: string | null
        }
        Returns: CustomerRow
      }
      customer_eligibility_approve_commitment: {
        Args: { p_rental_id: string; p_customer_id: string; p_reason: string }
        Returns: string
      }
      /**
       * One identification number, in full, and a record that somebody asked
       * for it. Checks membership server-side; a document in another agency
       * and one that never existed answer identically.
       */
      customer_document_reveal: {
        Args: { p_document_id: string }
        Returns: string
      }
      customer_record_credit: {
        Args: {
          p_customer_id: string
          p_amount_minor: number
          p_currency: string
          p_direction?: PaymentDirection
          p_method?: PaymentMethod
          p_paid_at?: string | null
          p_reference?: string | null
          p_notes?: string | null
          /** One per payment the person is making, not one per attempt. */
          p_idempotency_key?: string | null
        }
        Returns: PaymentRow
      }
      customer_apply_credit: {
        Args: {
          p_customer_id: string
          p_rental_id: string
          p_amount_minor: number
          p_idempotency_key: string | null
        }
        Returns: PaymentRow
      }
      find_customer_duplicates: {
        Args: {
          p_organization_id: string
          p_email?: string | null
          p_phone?: string | null
          p_documents?: Json
          p_exclude_customer_id?: string | null
        }
        Returns: CustomerDuplicateRow[]
      }
      plan_allows_public_booking: {
        Args: { p_organization_id: string }
        Returns: boolean | null
      }
      rental_adjust_deposit_requirement: {
        Args: {
          p_rental_id: string
          p_required_minor: number
          p_reason: string
          p_waive?: boolean
        }
        Returns: RentalRow
      }
      /**
       * W2-F01. The requirement history, which the table itself refuses to
       * answer: `20270103100000` revokes every table privilege and
       * `20270108100000` adds a deny-all policy a later migration asserts must
       * stay, so this function is the only door.
       */
      rental_deposit_requirement_history: {
        Args: { p_rental_id: string }
        Returns: RentalDepositRequirementChangeRow[]
      }
      customer_import_session_open: {
        Args: {
          p_organization_id: string
          p_reason: string
          p_minutes?: number
        }
        Returns: CustomerImportSessionRow
      }
      customer_import_session_close: {
        Args: { p_session_id: string }
        Returns: CustomerImportSessionRow
      }
      customer_import_create: {
        Args: {
          p_organization_id: string
          p_customer: Json
        }
        Returns: CustomerRow
      }
      /**
       * Service role only, and listed here for completeness rather than for a
       * browser to call: 20270105100000 grants EXECUTE to `postgres` and
       * `service_role` and to nothing else, so `authenticated` reaching for it
       * gets a 42501, not a customer. Its successors
       * `customer_create_with_phone_identity` and
       * `customer_update_with_phone_identity` are in the same position and are
       * deliberately absent, as is `public_booking_create_lead`; those three
       * are reached through their Edge Functions. Nothing in `src/` calls this
       * one.
       */
      customer_create_with_identity_decisions: {
        Args: {
          p_organization_id: string
          p_customer: Json
          p_decisions?: Json
        }
        Returns: CustomerRow
      }
      convert_booking_lead: {
        Args: ConvertBookingLeadArgs
        Returns: { customer_id: string; rental_id: string }[]
      }
      rental_apply_deposit: {
        Args: {
          p_rental_id: string
          p_amount_minor: number
          p_line_item_id: string
          p_reason?: string | null
          p_idempotency_key?: string | null
        }
        Returns: Json
      }
      rental_authorize_deposit_release: {
        Args: { p_rental_id: string; p_amount_minor: number; p_reason?: string | null }
        Returns: Json
      }
      rental_cancel_deposit_release: {
        Args: { p_release_id: string; p_reason?: string | null }
        Returns: Json
      }
      organization_deposit_summary: {
        Args: { p_organization_id: string }
        Returns: Json
      }
      rental_deposit_position: {
        Args: { p_rental_id: string }
        Returns: Json
      }
      rental_allocation_position: {
        Args: { p_rental_id: string }
        Returns: Json
      }
      invoice_summary: {
        Args: { p_organization_id: string }
        Returns: Json
      }
      money_summary: {
        Args: { p_organization_id: string }
        Returns: Json
      }
      rental_reverse_deposit_application: {
        Args: { p_transfer_id: string; p_reason?: string | null }
        Returns: Json
      }
      rental_settle_deposit_release: {
        Args: {
          p_release_id: string
          p_method?: PaymentMethod
          p_paid_at?: string | null
          p_reference?: string | null
          p_idempotency_key?: string | null
          /** Null returns whatever the authorization still has outstanding. */
          p_amount_minor?: number | null
        }
        Returns: Json
      }
      rental_reprice: {
        Args: { p_rental_id: string }
        Returns: Json
      }
      rental_reverse_charge: {
        Args: { p_line_item_id: string; p_reason: string }
        Returns: Json
      }
      rental_billable_days: {
        Args: { p_starts_at: string; p_ends_at: string }
        Returns: number
      }
      rental_period_conflicts: {
        Args: {
          p_vehicle_id: string
          p_starts_at: string
          p_ends_at: string
          p_exclude_rental_id?: string | null
        }
        Returns: RentalConflictRow[]
      }
      organization_expense_summary: {
        Args: { p_organization_id: string; p_from: string; p_to: string }
        Returns: ExpenseSummaryRow[]
      }
      expense_category_breakdown: {
        Args: { p_organization_id: string; p_from: string; p_to: string }
        Returns: ExpenseCategoryBreakdownRow[]
      }
      vehicle_operating_summary: {
        Args: { p_vehicle_id: string; p_from: string; p_to: string }
        Returns: VehicleOperatingSummaryRow[]
      }
      rental_expense_summary: {
        Args: { p_rental_id: string }
        Returns: RentalExpenseSummaryRow[]
      }
      expense_void: {
        Args: { p_expense_id: string; p_reason?: string | null }
        Returns: ExpenseRow
      }
      find_duplicate_vendors: {
        Args: {
          p_organization_id: string
          p_name: string
          p_tax_identifier?: string | null
          p_exclude_vendor_id?: string | null
        }
        Returns: DuplicateVendorRow[]
      }
      find_duplicate_expenses: {
        Args: {
          p_organization_id: string
          p_vendor_id?: string | null
          p_reference?: string | null
          p_amount_minor?: number | null
          p_currency?: string | null
          p_incurred_on?: string | null
          p_exclude_expense_id?: string | null
        }
        Returns: DuplicateExpenseRow[]
      }
      expense_category_usage: {
        Args: { p_category_id: string }
        Returns: ExpenseUsageRow[]
      }
      financing_annuity_payment: {
        Args: {
          p_financed_minor: number
          p_rate_bps: number
          p_installments: number
          p_frequency: FinancingFrequency
          p_balloon_minor?: number
        }
        Returns: number
      }
      financing_projected_schedule: {
        Args: {
          p_mode: FinancingMode
          p_financed_minor: number | null
          p_rate_bps: number | null
          p_installments: number | null
          p_installment_minor: number | null
          p_first_payment_on: string
          p_anchor_day: number
          p_frequency: FinancingFrequency
          p_balloon_minor?: number
        }
        Returns: FinancingProjectedInstallment[]
      }
      financing_due_obligations: {
        Args: { p_organization_id: string; p_within_days?: number }
        Returns: FinancingDueObligationRow[]
      }
      vehicle_financing_summary: {
        Args: { p_vehicle_id: string; p_from: string; p_to: string }
        Returns: VehicleFinancingSummaryRow[]
      }
      organization_financing_summary: {
        Args: { p_organization_id: string; p_from: string; p_to: string }
        Returns: OrganizationFinancingSummaryRow[]
      }
      financing_generate_schedule: {
        Args: { p_agreement_id: string }
        Returns: number
      }
      financing_activate_agreement: {
        Args: { p_agreement_id: string }
        Returns: FinancingAgreementRow
      }
      financing_record_payment: {
        Args: {
          p_agreement_id: string
          p_paid_on: string
          p_amount_minor: number
          p_installment_id?: string | null
          p_principal_minor?: number | null
          p_interest_minor?: number | null
          p_fees_minor?: number | null
          p_purpose?: FinancingPaymentPurpose
          p_method?: PaymentMethod | null
          p_reference?: string | null
          p_notes?: string | null
        }
        Returns: FinancingPaymentRow
      }
      financing_void_payment: {
        Args: { p_payment_id: string; p_reason?: string | null }
        Returns: FinancingPaymentRow
      }
      financing_close_agreement: {
        Args: {
          p_agreement_id: string
          p_status: FinancingAgreementStatus
          p_reason?: string | null
          p_payoff_on?: string | null
        }
        Returns: FinancingAgreementRow
      }
      find_duplicate_lenders: {
        Args: {
          p_organization_id: string
          p_name: string
          p_tax_identifier?: string | null
          p_exclude_lender_id?: string | null
        }
        Returns: DuplicateLenderRow[]
      }
      find_duplicate_financing_payments: {
        Args: {
          p_agreement_id: string
          p_paid_on: string
          p_amount_minor: number
          p_reference?: string | null
          p_exclude_payment_id?: string | null
        }
        Returns: DuplicateFinancingPaymentRow[]
      }
      gps_assign_unit: {
        Args: { p_vehicle_id: string; p_unit_id: string; p_note?: string | null }
        Returns: GpsUnitAssignmentRow
      }
      gps_unassign_unit: {
        Args: { p_assignment_id: string }
        Returns: GpsUnitAssignmentRow
      }
      gps_attention_signals: {
        Args: { p_organization_id: string }
        Returns: GpsAttentionSignalRow[]
      }
      gps_resolve_tracked_vehicle: {
        Args: { p_vehicle_id: string }
        Returns: Array<{
          organization_id: string
          vehicle_id: string
          unit_id: string
          unit_external_id: string
          connection_id: string
          provider: GpsProvider
          base_url: string
          connection_status: GpsConnectionStatus
          generation: number
        }>
      }
      lender_usage: {
        Args: { p_lender_id: string }
        Returns: FinancingUsageRow[]
      }
      expense_vendor_usage: {
        Args: { p_vendor_id: string }
        Returns: ExpenseUsageRow[]
      }
      billing_access: {
        Args: { p_organization_id: string }
        Returns: BillingAccessState
      }
      billing_overview: {
        Args: { p_organization_id: string }
        Returns: BillingOverviewRow[]
      }
      billing_available_plans: {
        Args: { p_organization_id: string }
        Returns: BillingPlanRow[]
      }
      billing_history: {
        Args: { p_organization_id: string; p_limit?: number }
        Returns: BillingHistoryRow[]
      }
      billing_set_email: {
        Args: { p_organization_id: string; p_email: string | null }
        Returns: undefined
      }
      notification_feed: {
        Args: {
          p_organization_id: string
          p_scope?: NotificationScope
          p_limit?: number
          p_offset?: number
        }
        Returns: NotificationRow[]
      }
      notification_unread_count: {
        Args: { p_organization_id: string }
        Returns: number
      }
      notification_mark_read: {
        Args: { p_organization_id: string; p_fingerprint: string }
        Returns: void
      }
      notification_mark_all_read: {
        Args: { p_organization_id: string }
        Returns: number
      }
      notification_dismiss: {
        Args: { p_organization_id: string; p_fingerprint: string }
        Returns: void
      }
      notification_snooze: {
        Args: { p_organization_id: string; p_fingerprint: string; p_until: string }
        Returns: void
      }
      notification_preferences_for: {
        Args: { p_organization_id: string }
        Returns: NotificationPreferenceRow[]
      }
      notification_preference_set: {
        Args: {
          p_organization_id: string
          p_category: NotificationCategory
          p_muted: boolean
        }
        Returns: void
      }
      team_directory: {
        Args: { p_organization_id: string }
        Returns: TeamMemberRow[]
      }
      team_invitations: {
        Args: {
          p_organization_id: string
          p_include_history?: boolean
          p_limit?: number
          p_offset?: number
        }
        Returns: TeamInvitationRow[]
      }
      team_events: {
        Args: { p_organization_id: string; p_limit?: number; p_offset?: number }
        Returns: TeamEventRow[]
      }
      team_seat_summary: {
        Args: { p_organization_id: string }
        Returns: TeamSeatSummaryRow[]
      }
      team_invitation_message: {
        Args: { p_invitation_id: string }
        Returns: TeamInvitationMessageRow[]
      }
      create_team_invitation: {
        Args: { p_organization_id: string; p_email: string; p_role: OrgRole }
        Returns: TeamInvitationIssueRow[]
      }
      resend_team_invitation: {
        Args: { p_invitation_id: string }
        Returns: TeamInvitationIssueRow[]
      }
      revoke_team_invitation: {
        Args: { p_invitation_id: string; p_reason?: string | null }
        Returns: void
      }
      record_invitation_delivery: {
        Args: { p_invitation_id: string; p_state: InvitationDelivery; p_detail?: string | null }
        Returns: void
      }
      accept_team_invitation: {
        Args: { p_token: string }
        Returns: AcceptInvitationRow[]
      }
      record_terms_acceptance: {
        Args: Record<string, never>
        Returns: void
      }
      change_team_member_role: {
        Args: { p_organization_id: string; p_user_id: string; p_role: OrgRole }
        Returns: void
      }
      remove_team_member: {
        Args: { p_organization_id: string; p_user_id: string }
        Returns: void
      }
      leave_organization: {
        Args: { p_organization_id: string }
        Returns: void
      }
      transfer_organization_ownership: {
        Args: { p_organization_id: string; p_user_id: string; p_outgoing_role?: OrgRole }
        Returns: void
      }
      report_business_summary: {
        Args: { p_organization_id: string; p_from: string; p_to: string }
        Returns: ReportBusinessSummaryRow[]
      }
      report_position_summary: {
        Args: { p_organization_id: string }
        Returns: ReportPositionSummaryRow[]
      }
      report_financial_series: {
        Args: {
          p_organization_id: string
          p_from: string
          p_to: string
          p_granularity: string
          p_currency: string
        }
        Returns: ReportSeriesRow[]
      }
      report_fleet_performance: {
        Args: { p_organization_id: string; p_from: string; p_to: string }
        Returns: ReportFleetRow[]
      }
      report_distance_revenue: {
        Args: { p_organization_id: string; p_from: string; p_to: string }
        Returns: ReportDistanceRevenueRow[]
      }
      report_utilisation_series: {
        Args: {
          p_organization_id: string
          p_from: string
          p_to: string
          p_granularity: string
        }
        Returns: ReportUtilisationRow[]
      }
      report_expense_breakdown: {
        Args: {
          p_organization_id: string
          p_from: string
          p_to: string
          p_dimension: ReportExpenseDimension
        }
        Returns: ReportExpenseRow[]
      }
      report_rental_operations: {
        Args: { p_organization_id: string; p_from: string; p_to: string }
        Returns: ReportRentalOperationsRow[]
      }
      report_rental_values: {
        Args: { p_organization_id: string; p_from: string; p_to: string }
        Returns: ReportRentalValueRow[]
      }
      report_customer_cohorts: {
        Args: { p_organization_id: string; p_from: string; p_to: string }
        Returns: ReportCustomerCohortRow[]
      }
      report_customer_balances: {
        Args: {
          p_organization_id: string
          p_currency?: string | null
          p_limit?: number
          p_offset?: number
        }
        Returns: ReportCustomerBalanceRow[]
      }
      report_customer_revenue: {
        Args: { p_organization_id: string; p_from: string; p_to: string; p_limit?: number }
        Returns: ReportCustomerRevenueRow[]
      }
      report_financing_position: {
        Args: { p_organization_id: string }
        Returns: ReportFinancingRow[]
      }
      report_gps_coverage: {
        Args: { p_organization_id: string }
        Returns: ReportGpsCoverageRow[]
      }
      report_compliance_summary: {
        Args: { p_organization_id: string; p_lead_days?: number | null }
        Returns: ReportComplianceRow[]
      }
      rental_is_overdue: {
        Args: { p_status: RentalStatus; p_ends_at: string; p_returned_at: string | null }
        Returns: boolean
      }
      rental_reschedule: {
        Args: {
          p_rental_id: string
          p_starts_at: string
          p_ends_at: string
          p_vehicle_id?: string | null
          p_amend_contract?: boolean
          p_reprice?: boolean | null
        }
        Returns: RentalRow
      }
      rental_usage: {
        Args: { p_rental_id: string }
        Returns: RentalUsageRow[]
      }
      rental_confirm: {
        Args: { p_rental_id: string }
        Returns: RentalRow
      }
      driver_availability: {
        Args: {
          p_organization_id: string
          p_customer_ids: string[]
          p_starts_at: string
          p_ends_at: string
          p_exclude_rental_id?: string | null
        }
        Returns: {
          customer_id: string
          available: boolean
          conflict_reference: string | null
          conflict_vehicle_plate: string | null
          conflict_vehicle_make: string | null
          conflict_vehicle_model: string | null
          conflict_starts_at: string | null
          conflict_ends_at: string | null
          conflict_is_custody: boolean | null
        }[]
      }
      rental_check_out: {
        Args: {
          p_rental_id: string
          p_odometer: number
          p_fuel_percent?: number | null
          p_notes?: string | null
          p_picked_up_at?: string | null
        }
        Returns: RentalRow
      }
      rental_check_in: {
        Args: {
          p_rental_id: string
          p_odometer: number
          p_fuel_percent?: number | null
          p_notes?: string | null
          p_returned_at?: string | null
        }
        Returns: RentalRow
      }
      rental_create: {
        Args: {
          p_vehicle_id: string
          p_customer_id: string
          p_primary_driver_id: string
          p_starts_at: string
          p_ends_at: string
          p_billable_days: number
          p_tax_rate_bps: number
          p_additional_driver_ids?: string[]
          p_pickup_location?: string | null
          p_return_location?: string | null
          p_tax_label?: string | null
          p_notes?: string | null
          p_deposit_minor?: number
          p_pricing_model?: RentalPricingModel
          p_daily_rate_minor?: number
          p_base_charge_minor?: number
          p_distance_rate_minor?: number
          p_included_distance?: number
          p_estimated_distance?: number | null
          /** The extras only. The hire charge is the database's to work out. */
          p_extras?: unknown
          p_confirm?: boolean
          p_idempotency_key?: string | null
        }
        Returns: RentalRow
      }
      rental_create_taxed: {
        Args: {
          p_vehicle_id: string
          p_customer_id: string
          p_primary_driver_id: string
          p_starts_at: string
          p_ends_at: string
          p_billable_days: number
          p_base_tax_ids?: string[]
          p_additional_driver_ids?: string[]
          p_pickup_location?: string | null
          p_return_location?: string | null
          p_notes?: string | null
          p_deposit_minor?: number
          p_pricing_model?: RentalPricingModel
          p_daily_rate_minor?: number
          p_base_charge_minor?: number
          p_distance_rate_minor?: number
          p_included_distance?: number
          p_estimated_distance?: number | null
          p_extras?: unknown
          p_confirm?: boolean
          p_idempotency_key?: string | null
        }
        Returns: RentalRow
      }
      rental_create_taxed_with_optional_products: {
        Args: { p_rental_input: unknown; p_optional_products?: unknown }
        Returns: RentalRow
      }
      optional_product_create: {
        Args: {
          p_organization_id: string
          p_name: string
          p_description: string | null
          p_charge_kind: RentalChargeKind
          p_unit_price_minor: number
          p_currency: string
          p_pricing_basis: string
          p_lifecycle_class: string
          p_tax_ids: string[]
        }
        Returns: string
      }
      optional_product_update: {
        Args: {
          p_product_id: string
          p_name: string
          p_description: string | null
          p_charge_kind: RentalChargeKind
          p_unit_price_minor: number
          p_currency: string
          p_pricing_basis: string
          p_lifecycle_class: string
          p_tax_ids: string[]
        }
        Returns: undefined
      }
      optional_product_archive: { Args: { p_product_id: string }; Returns: undefined }
      optional_product_restore: { Args: { p_product_id: string }; Returns: undefined }
      /**
       * Protection configuration for an existing product. Administrator only.
       * Every argument is nullable and clears the field when null: nothing is
       * defaulted, and no coverage wording or excess is ever generated.
       */
      optional_product_set_protection_configuration: {
        Args: {
          p_product_id: string
          p_package_group: string | null
          p_protection_classification: ProtectionClassification | null
          p_customer_excess_minor: number | null
          p_coverage_conditions: string | null
          p_coverage_exclusions: string | null
          p_display_order: number | null
          p_offered_at_checkout: boolean | null
        }
        Returns: undefined
      }
      /** Replaces the applicability list. An empty array means the whole fleet. */
      optional_product_set_vehicles: {
        Args: { p_product_id: string; p_vehicle_ids: string[] }
        Returns: undefined
      }
      /**
       * Attaches an accepted protection package to an unconsumed early-handover
       * quote, so the charge and the handover commit together.
       *
       * Accepting protection at an early handover cannot be ordered correctly
       * from the client: the line cannot be posted after the handover, has to
       * exist before it, and invalidates the quote if posted in between. This
       * posts nothing and moves no money -- the charge appears when
       * rental_early_handover_confirm runs, after its fingerprint check. Pass a
       * null product to clear a selection.
       */
      rental_early_handover_quote_set_protection: {
        Args: { p_quote_id: string; p_product_id: string | null }
        Returns: undefined
      }
      /**
       * Records a protection decision that is not an acceptance, before
       * handover. Acceptance follows from selling the protection product, so
       * it is refused here. The terms are resolved from the catalogue and the
       * rental; nothing commercial is taken from the caller.
       */
      rental_record_protection_decision: {
        Args: {
          p_rental_id: string
          p_decision: Exclude<ProtectionDecision, 'accepted'>
          p_offered_product_id?: string | null
        }
        Returns: RentalRow
      }
      optional_product_list: {
        Args: { p_organization_id: string }
        Returns: OptionalProductListRow[]
      }
      /**
       * Creates or updates a protection package whole -- product, taxes,
       * protection configuration and vehicle applicability -- in one
       * transaction, so a package is never left priced but uncovered. Pass a
       * null product id to create. An empty vehicle list means the whole fleet.
       */
      protection_package_upsert: {
        Args: {
          p_organization_id: string
          p_product_id: string | null
          p_name: string
          p_description: string | null
          p_unit_price_minor: number
          p_currency: string
          p_tax_ids: string[]
          p_protection_classification: ProtectionClassification | null
          p_customer_excess_minor: number | null
          p_coverage_conditions: string | null
          p_coverage_exclusions: string | null
          p_package_group: string | null
          p_display_order: number | null
          p_available_for_selection: boolean
          p_vehicle_ids: string[]
        }
        Returns: string
      }
      /**
       * Records that a member of staff reviewed the agreed protection with the
       * customer before handover. Creates no charge, and is not a customer
       * signature: the contract carries that.
       */
      rental_acknowledge_protection_terms: {
        Args: { p_rental_id: string }
        Returns: RentalRow
      }
      /**
       * Everything the desk decides at a return, in one read: the policy
       * proposals with their tax and their decision, and the distance charges
       * the engine posted by itself.
       */
      rental_charge_review: {
        Args: { p_rental_id: string }
        Returns: RentalChargeReviewRow[]
      }
      /**
       * Records that a vehicle left the fleet and takes it out of service.
       * Refuses one still on hire, still reserved, or with maintenance open.
       * Posts nothing to any ledger and computes no gain or loss.
       */
      vehicle_dispose: {
        Args: {
          p_vehicle_id: string
          p_method: VehicleDisposalMethod
          p_disposed_on: string
          p_proceeds_minor?: number | null
          p_proceeds_currency?: string | null
          p_counterparty?: string | null
          p_reference?: string | null
          p_notes?: string | null
        }
        Returns: VehicleDisposalRow
      }
      /** Brings a retired vehicle back, keeping the disposal and the reason. */
      vehicle_disposal_reverse: {
        Args: { p_vehicle_id: string; p_reason: string }
        Returns: VehicleDisposalRow
      }
      /** Vehicles retired in a period, with proceeds against acquisition. */
      report_vehicle_disposals: {
        Args: { p_organization_id: string; p_from: string; p_to: string }
        Returns: ReportVehicleDisposalRow[]
      }
      /**
       * Per vehicle: days in service, on hire, in the workshop and actually
       * available, with utilisation against each denominator.
       */
      report_fleet_availability: {
        Args: { p_organization_id: string; p_from: string; p_to: string }
        Returns: ReportFleetAvailabilityRow[]
      }
      /**
       * The same money and days, rolled up to the rental category. Summed
       * from the two reports above, so the totals cannot disagree with them.
       */
      report_fleet_by_category: {
        Args: { p_organization_id: string; p_from: string; p_to: string }
        Returns: ReportFleetByCategoryRow[]
      }
      /** Total minutes the fleet was out of service in a window. */
      maintenance_fleet_downtime: {
        Args: { p_organization_id: string; p_from: string; p_to: string }
        Returns: number
      }
      /**
       * Every table holding this agency's data, with its row count, and
       * whether it is in the export or retained by the platform. Built from
       * the same inventory the account purge deletes.
       */
      organization_export_manifest: {
        Args: { p_organization_id: string }
        Returns: OrganizationExportManifestRow[]
      }
      /**
       * One page of one table of an agency's own data, as JSON. Secret-shaped
       * columns are removed from every row.
       */
      organization_export_page: {
        Args: {
          p_organization_id: string
          p_table_name: string
          p_offset?: number
          p_limit?: number
        }
        Returns: Json[]
      }
      /**
       * Everything recorded about one agency, from ten tables, in one
       * time-ordered read. Administrators only.
       */
      organization_audit_trail: {
        Args: {
          p_organization_id: string
          p_from: string
          p_to: string
          p_limit?: number
          p_offset?: number
        }
        Returns: OrganizationAuditEntryRow[]
      }
      /**
       * Counts one failure against an agency, by hour, surface and code. Any
       * member may report; a malformed report is dropped rather than raised.
       */
      record_operational_event: {
        Args: {
          p_organization_id: string
          p_surface: string
          p_code: string
          p_message?: string | null
        }
        Returns: undefined
      }
      /** What has been failing in this agency, by surface and code. */
      organization_operational_summary: {
        Args: { p_organization_id: string; p_from: string; p_to: string }
        Returns: OrganizationOperationalSummaryRow[]
      }
      /** Every proposal on a rental, decided or not. */
      rental_proposed_charges_list: {
        Args: { p_rental_id: string }
        Returns: RentalProposedChargeRow[]
      }
      /**
       * Posts a proposed charge through the ordinary taxed line-item path, at
       * the proposed amount or an adjusted one with a reason. Refused once the
       * proposal has been decided. A null tax list means the taxes the rental
       * already carries; an empty one means no tax, deliberately.
       */
      rental_proposed_charge_confirm: {
        Args: {
          p_proposal_id: string
          p_amount_minor?: number | null
          p_reason?: string | null
          p_tax_ids?: string[] | null
        }
        Returns: RentalProposedChargeRow
      }
      /** Closes a proposal without charging. The reason is required. */
      rental_proposed_charge_waive: {
        Args: { p_proposal_id: string; p_reason: string }
        Returns: RentalProposedChargeRow
      }
      /**
       * A manager assessment of one incident. The assessed figure is always
       * recorded in full; where the customer is liable for something after the
       * agreed protection, it also raises a proposal that still has to be
       * confirmed. A zero customer liability is a valid outcome and produces
       * no charge, so the ASSESSMENT is what comes back, not the proposal.
       */
      rental_propose_damage_charge: {
        Args: {
          p_rental_id: string
          p_incident_id: string
          p_assessed_amount_minor: number
          p_assessment_notes: string
        }
        Returns: RentalDamageAssessmentRow
      }
      /** Every damage assessment on one rental, charged or covered in full. */
      rental_damage_assessment_list: {
        Args: { p_rental_id: string }
        Returns: RentalDamageAssessmentSummary[]
      }
      rental_add_optional_product: {
        Args: {
          p_rental_id: string
          p_product_id: string
          p_quantity: number
          p_expected_price_minor: number
          p_expected_tax_version_ids: string[]
          p_request_id: string
        }
        Returns: string
      }
      rental_optional_product_preview: {
        Args: { p_rental_id: string; p_product_id: string; p_quantity?: number }
        Returns: Json
      }
      rental_optional_product_timeline: {
        Args: { p_rental_id: string }
        Returns: Json[]
      }
      rental_add_charge: {
        Args: {
          p_rental_id: string
          p_kind: RentalChargeKind
          p_description: string
          p_quantity: number
          p_unit_amount_minor: number
          p_is_taxable: boolean
          p_tax_ids?: string[]
          p_sort_order?: number
        }
        Returns: RentalLineItemRow
      }
      rental_distance_reconciliation: {
        Args: { p_rental_id: string; p_return_odometer?: number | null }
        Returns: RentalDistanceReconciliationRow[]
      }
      rental_complete: {
        Args: { p_rental_id: string }
        Returns: RentalRow
      }
      rental_cancel: {
        Args: { p_rental_id: string; p_reason?: string | null; p_fee_minor?: number }
        Returns: RentalRow
      }
      rental_cancel_taxed: {
        Args: {
          p_rental_id: string
          p_reason?: string | null
          p_fee_minor?: number
          p_tax_ids?: string[]
        }
        Returns: RentalRow
      }
      rental_move_to_account: {
        Args: { p_rental_id: string; p_amount_minor: number; p_idempotency_key: string | null }
        Returns: PaymentRow
      }
      rental_set_cancellation_fee: {
        Args: { p_rental_id: string; p_fee_minor: number }
        Returns: RentalRow
      }
      rental_set_cancellation_fee_taxed: {
        Args: { p_rental_id: string; p_fee_minor: number; p_tax_ids?: string[] }
        Returns: RentalRow
      }
      rental_record_no_show: {
        Args: { p_rental_id: string; p_fee_minor: number; p_reason: string | null }
        Returns: RentalRow
      }
      rental_record_no_show_taxed: {
        Args: {
          p_rental_id: string
          p_fee_minor?: number
          p_reason?: string | null
          p_tax_ids?: string[]
        }
        Returns: RentalRow
      }
      rental_correct_return_odometer: {
        Args: {
          p_rental_id: string
          p_return_odometer: number
          p_reason: string
          p_idempotency_key: string | null
        }
        Returns: RentalOdometerCorrectionRow
      }
      rental_extend: {
        Args: {
          p_rental_id: string
          p_new_ends_at: string
          p_charge_minor?: number
          p_charge_description?: string | null
          p_additional_days?: number | null
        }
        Returns: RentalRow
      }
      rental_substitute_vehicle: {
        Args: { p_rental_id: string; p_vehicle_id: string }
        Returns: RentalRow
      }
      rental_swap_vehicle: {
        Args: {
          p_rental_id: string
          p_vehicle_id: string
          p_reason: RentalAssignmentReason
          p_reason_notes: string
          p_swap_at: string
          p_odometer: number
          p_fuel_percent: number | null
          p_consent_reference: string | null
          p_operation_key: string
        }
        Returns: RentalRow
      }
      rental_assignment_history: {
        Args: { p_rental_id: string }
        Returns: RentalAssignmentHistoryRow[]
      }
      rental_record_payment: {
        Args: {
          p_rental_id: string
          p_amount_minor: number
          p_direction: PaymentDirection
          p_purpose: PaymentPurpose
          p_method?: PaymentMethod
          p_paid_at?: string | null
          p_reference?: string | null
          p_notes?: string | null
          /** One per payment the person is making, not one per attempt. */
          p_idempotency_key?: string | null
          /**
           * RD-4. Links this row to the other half of an internal
           * customer-account transfer. Written only by the two functions that
           * move money between a booking and an account; a deferred
           * constraint refuses the commit unless it names a balanced pair.
           */
          p_account_transfer_id?: string | null
        }
        Returns: PaymentRow
      }
      rental_void_payment: {
        Args: { p_payment_id: string; p_reason?: string | null }
        Returns: PaymentRow
      }
      rental_issue_contract: {
        Args: { p_rental_id: string; p_reason?: string | null }
        Returns: RentalContractRow
      }
      vehicles_available_between: {
        Args: {
          p_organization_id: string
          p_from: string
          p_to: string
          p_exclude_rental_id?: string | null
        }
        Returns: string[]
      }
      vehicle_take_off_road: {
        Args: { p_vehicle_id: string; p_reason: string }
        Returns: VehicleRow
      }
      vehicle_return_to_service: {
        Args: { p_vehicle_id: string }
        Returns: VehicleRow
      }
      vehicle_resolve_legacy_maintenance: {
        Args: { p_vehicle_id: string; p_reason: string }
        Returns: VehicleRow
      }
      maintenance_vehicle_downtime: {
        Args: { p_vehicle_id: string; p_from: string; p_to: string }
        Returns: number
      }
      maintenance_actual_cost: {
        Args: { p_maintenance_id: string }
        Returns: number
      }
      maintenance_reschedule: {
        Args: {
          p_maintenance_id: string
          p_scheduled_start: string | null
          p_expected_completion: string | null
        }
        Returns: unknown
      }
      maintenance_set_service_plan: {
        Args: {
          p_maintenance_id: string
          p_interval_days: number | null
          p_interval_odometer: number | null
          p_next_service_on: string | null
          p_next_service_odometer: number | null
        }
        Returns: unknown
      }
      maintenance_link_expense: {
        Args: { p_maintenance_id: string; p_expense_id: string }
        Returns: unknown
      }
      maintenance_unlink_expense: {
        Args: { p_expense_id: string }
        Returns: unknown
      }
      mfa_generate_recovery_codes: {
        Args: Record<string, never>
        Returns: string[]
      }
      mfa_record_enrolment: {
        Args: Record<string, never>
        Returns: undefined
      }
      organization_tax_list: {
        Args: { p_organization_id: string }
        Returns: TaxConfigurationRpcRow[]
      }
      /** W2-F03. What archiving a tax would affect, before it is archived. */
      organization_tax_dependents: {
        Args: { p_tax_id: string }
        Returns: OrganizationTaxDependentRow[]
      }
      rental_tax_document_facts: {
        Args: { p_rental_id: string }
        Returns: Json
      }
      organization_tax_create: {
        Args: {
          p_organization_id: string
          p_tax_code: string
          p_display_name: string
          p_rate_ppm: number
          p_registration_identifier?: string | null
        }
        Returns: string
      }
      organization_tax_update: {
        Args: {
          p_tax_id: string
          p_display_name: string
          p_rate_ppm: number
          p_registration_identifier?: string | null
        }
        Returns: undefined
      }
      organization_tax_archive: {
        Args: { p_tax_id: string }
        Returns: undefined
      }
      organization_tax_restore: {
        Args: { p_tax_id: string }
        Returns: undefined
      }
    }
    Enums: {
      org_role: OrgRole
      member_status: MemberStatus
      vehicle_status: VehicleStatus
      fuel_type: FuelType
      transmission_type: TransmissionType
      body_type: BodyType
      drivetrain: Drivetrain
      vehicle_equipment: VehicleEquipment
      customer_type: CustomerType
      customer_eligibility_state: CustomerEligibilityState
      identity_document_type: IdentityDocumentType
      customer_document_type: CustomerDocumentType
      rental_status: RentalStatus
      rental_payment_status: RentalPaymentStatus
      rental_driver_role: RentalDriverRole
      payment_direction: PaymentDirection
      payment_purpose: PaymentPurpose
      payment_method: PaymentMethod
      rental_charge_kind: RentalChargeKind
      rental_condition_phase: RentalConditionPhase
      contract_status: ContractStatus
      invoice_kind: InvoiceKind
      invoice_status: InvoiceStatus
      expense_category: ExpenseCategory
      expense_allocation: ExpenseAllocation
      expense_status: ExpenseStatus
      expense_source: ExpenseSource
      expense_document_kind: ExpenseDocumentKind
      expense_change_kind: ExpenseChangeKind
      vehicle_document_type: VehicleDocumentType
      vehicle_acquisition_method: VehicleAcquisitionMethod
      lender_kind: LenderKind
      financing_agreement_type: FinancingAgreementType
      financing_agreement_status: FinancingAgreementStatus
      financing_mode: FinancingMode
      financing_frequency: FinancingFrequency
      financing_payment_purpose: FinancingPaymentPurpose
      financing_payment_status: FinancingPaymentStatus
      financing_document_kind: FinancingDocumentKind
      financing_change_kind: FinancingChangeKind
      gps_provider: GpsProvider
      gps_connection_status: GpsConnectionStatus
      gps_unit_availability: GpsUnitAvailability
      gps_movement_state: GpsMovementState
      gps_assignment_role: GpsAssignmentRole
      gps_sync_outcome: GpsSyncOutcome
      notification_category: NotificationCategory
      notification_severity: NotificationSeverity
    }
    CompositeTypes: Record<never, never>
  }
}

export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row']
export type TablesInsert<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Insert']
export type TablesUpdate<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Update']

export type Organization = Tables<'organizations'>
export type OrganizationMember = Tables<'organization_members'>
export type OrganizationSettings = Tables<'organization_settings'>
export type Profile = Tables<'profiles'>
export type Vehicle = Tables<'vehicles'>
export type Customer = Tables<'customers'>
export type CustomerEligibilityState = 'can_rent' | 'flagged' | 'restricted' | 'do_not_rent'
export type Rental = Tables<'rentals'>
export type Payment = Tables<'payments'>
export type Expense = Tables<'expenses'>
export type FinancingAgreement = Tables<'financing_agreements'>
export type Lender = Tables<'lenders'>
export type FinancingInstallment = Tables<'financing_installments'>
export type FinancingPayment = Tables<'financing_payments'>
export type FinancingDocument = Tables<'financing_documents'>
export type FinancingChangeEvent = Tables<'financing_change_events'>
export type FinancingAgreementOverview =
  Database['public']['Views']['financing_agreement_overview']['Row']
export type FinancingInstallmentStatus =
  Database['public']['Views']['financing_installment_status']['Row']
export type GpsProviderConnection = Tables<'gps_provider_connections'>
export type GpsUnit = Tables<'gps_units'>
export type GpsUnitAssignment = Tables<'gps_unit_assignments'>
export type GpsPosition = Tables<'gps_positions'>
export type GpsSyncRun = Tables<'gps_sync_runs'>
export type GpsFleetEntry = Database['public']['Views']['gps_fleet']['Row']
export type GpsUnitInventory = Database['public']['Views']['gps_unit_inventory']['Row']
export type PaymentLedgerEntry = Database['public']['Views']['payment_ledger']['Row']
export type CustomerMessageLogEntry = Database['public']['Views']['customer_message_log']['Row']
export type AllocationLedgerEntry = Database['public']['Views']['allocation_ledger']['Row']
export type OutstandingBalance = Database['public']['Views']['outstanding_balances']['Row']
export type InvoiceLedgerEntry = Database['public']['Views']['invoice_ledger']['Row']
export type VehicleDocument = Tables<'vehicle_documents'>
export type VehicleImage = Tables<'vehicle_images'>
export type VehicleFleetEntry = Database['public']['Views']['vehicle_fleet']['Row']
/**
 * What a read of an identification record actually returns.
 *
 * `document_number` is deliberately absent: `authenticated` has no SELECT on
 * that column since 20270218100000, so asking for it is refused by the
 * database. Anything that needs the number asks `customer_document_reveal`,
 * which checks membership and records who asked. Omitting it here makes a
 * read of it a type error rather than a runtime refusal.
 */
export type CustomerDocument = Omit<Tables<'customer_documents'>, 'document_number'>
export type CustomerDirectoryEntry = Database['public']['Views']['customer_directory']['Row']
export type RentalLineItem = Tables<'rental_line_items'>
/**
 * A charge with the deposit money currently applied to it, derived by
 * `app.deposit_applied_to_line`. A charge carrying one cannot be reversed
 * until the deduction is, and this is how the screen knows before it tries.
 */
export type RentalLineItemWithDeposit =
  Database['public']['Views']['rental_line_item_deposits']['Row']
export type RentalPricingAmendment = Tables<'rental_pricing_amendments'>
export type RentalContract = Tables<'rental_contracts'>
export type IncidentCost = Database['public']['Functions']['incident_cost']['Returns'][number]
export type RentalOdometerCorrection =
  Database['public']['Functions']['rental_correct_return_odometer']['Returns']
export type RentalInvoice = Tables<'rental_invoices'>
export type RentalInvoicePosition =
  Database['public']['Functions']['rental_invoice_position']['Returns'][number]
export type PaymentAllocation = Tables<'payment_allocations'>
export type RentalConditionPhoto = Tables<'rental_condition_photos'>
export type RentalDriver = Tables<'rental_drivers'>
export type RentalBoardEntry = Database['public']['Views']['rental_board']['Row']
export type RentalDepositBoardEntry = Database['public']['Views']['rental_board_deposits']['Row']
export type CustomerPaymentEntry = Database['public']['Views']['customer_payment_ledger']['Row']
export type RentalScheduleEntry = Database['public']['Views']['rental_schedule']['Row']
export type ExpenseCategoryRecord = Tables<'expense_categories'>
export type ExpenseVendor = Tables<'expense_vendors'>
export type ExpenseAttachment = Tables<'expense_attachments'>
export type ExpenseChangeEvent = Tables<'expense_change_events'>
export type ExpenseLedgerEntry = Database['public']['Views']['expense_ledger']['Row']
export type DepositRelease = Database['public']['Tables']['rental_deposit_releases']['Row']
export type RentalConflict = RentalConflictRow
