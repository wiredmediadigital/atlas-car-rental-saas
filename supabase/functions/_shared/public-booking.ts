/**
 * Every decision the public booking surface makes.
 *
 * One Edge Function is the whole public surface of this feature, and this is
 * where it thinks. The entrypoint (`public-booking/index.ts`) is a Deno shim
 * that builds effects and dispatches; an entrypoint is outside tsconfig and no
 * test can reach it, so a branch there is a branch nothing checks.
 *
 * THE BROWSER NEVER TOUCHES THE DATABASE. `anon` has no grant on any table or
 * function in this feature. The effects below are the service role calling
 * app.public_booking_agency, app.public_booking_vehicles and
 * app.public_booking_create_lead, each of which checks for itself.
 *
 * WHAT A STRANGER MAY LEARN IS DECIDED HERE AS WELL AS IN SQL. The database
 * refuses to answer for an agency that is not publishing; this module makes
 * sure the refusal reads the same as one for an agency that does not exist, and
 * that a database error never reaches the browser in words. Those messages name
 * whether an agency stopped paying or withdrew a car, which is the agency's
 * business and not the visitor's.
 */

import {
  ADDRESS_RULE,
  EMAIL_RULE,
  checkRate,
  looksAutomated,
  type RateState,
} from './public-booking-rates.ts'

// ---------------------------------------------------------------- shapes ----

/** Mirrors the organizations.slug check in 20260813090100. */
const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,60}[a-z0-9])?$/

const MAX_DAYS = 370
const MILLISECONDS_PER_DAY = 86_400_000
/** A visitor whose clock or timezone puts this morning in the past is fine. */
const PAST_GRACE_MS = MILLISECONDS_PER_DAY

const MAX_NAME = 120
const MAX_EMAIL = 320
const MAX_PHONE = 40
const MAX_NOTE = 2000

/** How long a signed URL for a logo or a photograph lives. */
export const IMAGE_URL_TTL_SECONDS = 600

export interface BookingQuery {
  slug: string
  /** Absent when the visitor has not chosen; the agency's default window is used. */
  from: string | null
  to: string | null
}

export interface RequestSubmission {
  slug: string
  vehicleId: string
  from: string
  to: string
  fullName: string
  email: string
  phone: string
  phoneCountryCode: string
  phoneE164: string
  note: string | null
  /**
   * How far the visitor expects to drive, where the vehicle is hired on a
   * daily rate plus distance.
   *
   * THE ONLY FIGURE A STRANGER SUPPLIES, and it is deliberately a distance
   * rather than an amount: there is still no price parameter anywhere on this
   * boundary, so a forged request has nothing to put a rate in. What it costs
   * is worked out from the vehicle inside the database.
   *
   * Null for every other model, where it would mean nothing — those hires
   * charge distance from the odometer at return, and a visitor cannot commit
   * to a figure that is not part of their contract.
   */
  estimatedDistance: number | null
  honeypot: string | null
  startedAt: number | null
}

/** Server supplied semantic check for the ISO region selected with E.164. */
export type PhoneCountryValidator = (
  originalPhone: string,
  phoneE164: string,
  countryCode: string,
) => boolean

export interface BookingError {
  error: true
  status: 400 | 404 | 429 | 503
  /** A fixed phrase. Never a database message, never the reason a rule fired. */
  message: string
}

export interface AgencyRow {
  organization_id: string
  name: string
  logo_path: string | null
  phone: string | null
  time_zone: string
  default_currency: string
  accepts_requests: boolean
}

export interface VehicleRow {
  vehicle_id: string
  make: string
  model: string
  model_year: number | null
  category: string | null
  transmission: string | null
  fuel_type: string | null
  seats: number | null
  doors: number | null
  image_path: string | null
  currency: string
  daily_rate_minor: number
  billable_days: number
  quoted_total_minor: number
  is_available: boolean
  pricing_model: string
  base_charge_minor: number
  distance_rate_minor: number
  included_distance: number
  distance_unit: string
  /*
   * The four specifications added by 20261227100000. Facts about the car a
   * renter is choosing between vehicles on -- never about the agency, the
   * owner, what was paid for it or who has hired it. Nothing here is charged
   * for: equipment is bolted to the vehicle and travels with it.
   */
  body_type: string | null
  drivetrain: string | null
  luggage_capacity: number | null
  vehicle_equipment: string[] | null
}

export interface BookingDeps {
  findAgency(slug: string): Promise<AgencyRow | null>
  listVehicles(organizationId: string, from: string, to: string): Promise<VehicleRow[]>
  /**
   * RD-2. The deposit for each listed vehicle, in ONE call. A vehicle that
   * has not opted in is absent from the result rather than answered for.
   */
  resolveDeposits?(
    organizationId: string,
    vehicleIds: readonly string[],
  ): Promise<{ vehicle_id: string; amount_minor: number }[]>
  createLead(input: {
    organizationId: string
    vehicleId: string
    from: string
    to: string
    fullName: string
    email: string
    phone: string
    phoneCountryCode: string
    phoneE164: string
    note: string | null
    estimatedDistance: number | null
  }): Promise<{ leadId: string; reference: string; created: boolean }>
  /**
   * Tells both sides a request arrived. Called only for a lead this call
   * actually created, so a retried submission sends nothing a second time.
   *
   * It must never throw: the lead exists, the renter has their reference on
   * screen, and a mail provider having a bad minute is not a reason to tell
   * them their request failed.
   */
  announce(lead: { leadId: string; reference: string }, agency: AgencyRow): Promise<void>
  /**
   * Short-lived URLs for a logo and photographs held in two private buckets.
   *
   * The two are named separately because they live in different buckets and
   * only this module knows which path came from where. Handing over one flat
   * list would make the caller guess from the shape of a key, which is a
   * wrong-bucket bug waiting for the first agency whose logo key has a slash
   * in it.
   */
  signImages(input: {
    logo: string | null
    photos: readonly string[]
  }): Promise<Map<string, string>>
  now(): number
  rate: RateState
  /** The caller's address, for rate limiting only. Never stored. */
  address: string
  log(message: string): void
}

export type BookingDecision = { status: number; body: unknown }

// ------------------------------------------------------------- messages ----

/*
 * Every message a visitor can be shown. Fixed phrases, chosen so that none of
 * them distinguishes a case the visitor has no business distinguishing: an
 * agency that does not exist and one that switched its page off share NOT_FOUND
 * byte for byte, and every refusal of a submission that is not about what the
 * visitor typed shares UNAVAILABLE.
 */
const NOT_FOUND = 'This booking page is not available.'
const BAD_DATES = 'Please choose a pick-up date and a return date in the future.'
const BAD_DETAILS = 'Please check the details and try again.'
const UNAVAILABLE = 'That car is not available for those dates.'
const CLOSED_TO_REQUESTS = 'This agency is not taking requests online at the moment.'
const TOO_MANY = 'Please wait a little before sending another request.'
const TROUBLE = 'Something went wrong. Please try again shortly.'

function fail(status: BookingError['status'], message: string): BookingError {
  return { error: true, status, message }
}

export function isError(value: unknown): value is BookingError {
  return typeof value === 'object' && value !== null && (value as BookingError).error === true
}

// --------------------------------------------------------------- parsing ----

function trimmed(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (text === '' || text.length > max) return null
  return text
}

/** Absent, or the trimmed text, or TOO_LONG -- which is not the same as absent. */
const TOO_LONG = Symbol('too long')

/**
 * An optional field, kept separate from `trimmed` so that "they left it blank"
 * and "they wrote more than the column takes" cannot collapse into one answer.
 * Folding them together drops what somebody actually typed and tells them
 * nothing, which is the worst of the three things this could do.
 */
function optional(value: unknown, max: number): string | null | typeof TOO_LONG {
  if (value === null || value === undefined) return null
  if (typeof value !== 'string') return TOO_LONG
  const text = value.trim()
  if (text === '') return null
  return text.length > max ? TOO_LONG : text
}

/** ISO instants only, which is what the page sends and what Postgres stores. */
function instant(value: unknown): string | null {
  if (typeof value !== 'string' || value.trim() === '') return null
  const at = Date.parse(value)
  return Number.isFinite(at) ? new Date(at).toISOString() : null
}

/**
 * Whether a window is one this product will quote.
 *
 * Shared by the page read and the submission so that a visitor cannot be shown
 * a quote the write would refuse. The same three rules live in
 * app.public_booking_create_lead; these exist to say so in a sentence rather
 * than to be the only check.
 */
export function windowProblem(from: string, to: string, now: number): string | null {
  const start = Date.parse(from)
  const end = Date.parse(to)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return BAD_DATES
  if (end <= start) return BAD_DATES
  if (start < now - PAST_GRACE_MS) return BAD_DATES
  if (Math.ceil((end - start) / MILLISECONDS_PER_DAY) > MAX_DAYS) return BAD_DATES
  return null
}

export function parseBookingQuery(url: URL): BookingQuery | BookingError {
  const slug = (url.searchParams.get('slug') ?? '').trim().toLowerCase()
  if (!SLUG_PATTERN.test(slug)) return fail(404, NOT_FOUND)

  const rawFrom = url.searchParams.get('from')
  const rawTo = url.searchParams.get('to')
  if (rawFrom === null && rawTo === null) return { slug, from: null, to: null }

  const from = instant(rawFrom)
  const to = instant(rawTo)
  if (from === null || to === null) return fail(400, BAD_DATES)
  return { slug, from, to }
}

/** The largest distance this boundary will carry. Mirrors the database's. */
const MAX_DISTANCE = 1_000_000

/** A whole, non-negative distance, `null` for absent, `TOO_LONG` for refused. */
function distance(value: unknown): number | null | typeof TOO_LONG {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'number' && typeof value !== 'string') return TOO_LONG
  const parsed = typeof value === 'number' ? value : Number(value.trim())
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > MAX_DISTANCE) return TOO_LONG
  return parsed
}

export function parseRequestBody(
  raw: unknown,
  phoneCountryValidator: PhoneCountryValidator,
): RequestSubmission | BookingError {
  if (typeof raw !== 'object' || raw === null) return fail(400, BAD_DETAILS)
  const body = raw as Record<string, unknown>

  const slug = (typeof body.slug === 'string' ? body.slug : '').trim().toLowerCase()
  if (!SLUG_PATTERN.test(slug)) return fail(404, NOT_FOUND)

  const vehicleId = trimmed(body.vehicleId, 64)
  const from = instant(body.from)
  const to = instant(body.to)
  const fullName = trimmed(body.fullName, MAX_NAME)
  const email = trimmed(body.email, MAX_EMAIL)

  if (vehicleId === null || fullName === null || email === null) return fail(400, BAD_DETAILS)
  // Shape only. The email_address domain is what actually decides, and a
  // stricter rule here would reject addresses the database would have taken.
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail(400, BAD_DETAILS)
  if (from === null || to === null) return fail(400, BAD_DATES)

  const phone = trimmed(body.phone, MAX_PHONE)
  const phoneCountryCode = trimmed(body.phoneCountryCode, 2)?.toUpperCase() ?? null
  const note = optional(body.note, MAX_NOTE)
  if (phone === null || phoneCountryCode === null || note === TOO_LONG) {
    return fail(400, BAD_DETAILS)
  }
  const phoneE164 = trimmed(body.phoneE164, 16)
  if (
    !/^[A-Z]{2}$/.test(phoneCountryCode) ||
    phoneE164 === null ||
    !/^\+[1-9][0-9]{1,14}$/.test(phoneE164) ||
    !phoneCountryValidator(phone, phoneE164, phoneCountryCode)
  )
    return fail(400, BAD_DETAILS)

  /*
   * A whole number of distance units, or nothing. A decimal, a negative, a
   * string, or a figure nobody drives is refused here rather than carried to
   * the database to be refused there — the database refuses it too, and says
   * so in a sentence meant for a log rather than for a stranger.
   */
  const estimatedDistance = distance(body.estimatedDistance)
  if (estimatedDistance === TOO_LONG) return fail(400, BAD_DETAILS)

  return {
    slug,
    vehicleId,
    from,
    to,
    fullName,
    email,
    phone,
    phoneCountryCode,
    phoneE164,
    note,
    estimatedDistance,
    honeypot: typeof body.company === 'string' ? body.company : null,
    startedAt: typeof body.startedAt === 'number' ? body.startedAt : null,
  }
}

// ------------------------------------------------------- the default window ----

/**
 * The window a visitor sees before choosing one: tomorrow to three days later,
 * in the agency's own time zone, at a civilised hour.
 *
 * IN THE AGENCY'S TIME ZONE, because "tomorrow" is a local idea. A Paris agency
 * looked up by someone in Auckland should offer tomorrow in Paris -- the day
 * its counter is open -- and the server's own zone is nobody's answer.
 *
 * The quote itself is NOT computed from local dates: public.rental_billable_days
 * counts elapsed 24-hour days deliberately. The time zone belongs to choosing
 * which days to offer, not to counting them.
 */
export function defaultWindow(timeZone: string, now: number): { from: string; to: string } {
  const start = atLocalHour(new Date(now + MILLISECONDS_PER_DAY), timeZone, 10)
  return {
    from: new Date(start).toISOString(),
    to: new Date(start + 3 * MILLISECONDS_PER_DAY).toISOString(),
  }
}

/** The instant at which `hour` o'clock begins, that day, in that zone. */
function atLocalHour(day: Date, timeZone: string, hour: number): number {
  const parts = localParts(day, timeZone)
  if (parts === null) {
    // An unknown zone is a misconfigured agency, not a reason to serve nothing.
    const utc = new Date(day)
    utc.setUTCHours(hour, 0, 0, 0)
    return utc.getTime()
  }
  const guess = Date.UTC(parts.year, parts.month - 1, parts.day, hour, 0, 0, 0)
  // Date.UTC treated the local calendar date as UTC, so it is wrong by exactly
  // the zone's offset at that moment. Measuring the offset there corrects it.
  return guess - offsetAt(guess, timeZone)
}

function localParts(
  at: Date,
  timeZone: string,
): { year: number; month: number; day: number } | null {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(at)
    const find = (type: string) => Number(parts.find((part) => part.type === type)?.value)
    const year = find('year')
    const month = find('month')
    const day = find('day')
    if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null
    return { year, month, day }
  } catch {
    return null
  }
}

/** How far ahead of UTC the zone is at that instant, in milliseconds. */
function offsetAt(instantMs: number, timeZone: string): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(new Date(instantMs))
    const find = (type: string) => Number(parts.find((part) => part.type === type)?.value)
    const asUtc = Date.UTC(
      find('year'),
      find('month') - 1,
      find('day'),
      find('hour') % 24,
      find('minute'),
      find('second'),
    )
    return asUtc - instantMs
  } catch {
    return 0
  }
}

// --------------------------------------------------------------- serving ----

/**
 * The agency as the page receives it. Exported, with PublicVehicle and
 * PublicBookingPage below, because the browser declares the same three shapes
 * (the Deno and Vite module graphs are separate) and
 * src/features/booking/booking-shape.check.ts pins the two copies together at
 * tsc time -- the same arrangement public-pricing.ts has.
 */
export interface PublicAgency {
  name: string
  phone: string | null
  logoUrl: string | null
  timeZone: string
  currency: string
  acceptsRequests: boolean
}

/** One vehicle on the page: what it is, what it costs, and whether it is free. */
export interface PublicVehicle {
  id: string
  make: string
  model: string
  year: number | null
  category: string | null
  transmission: string | null
  fuelType: string | null
  seats: number | null
  doors: number | null
  imageUrl: string | null
  currency: string
  dailyRateMinor: number
  billableDays: number
  quotedTotalMinor: number
  /**
   * RD-2. The security deposit this vehicle would require, resolved by the
   * database through the same function the internal reservation flow and the
   * confirmation trigger use. Public booking has no calculation of its own.
   *
   * SEPARATE FROM THE PRICE, and null when it could not be resolved -- a page
   * must then say nothing rather than promise a figure.
   */
  securityDepositMinor: number | null
  isAvailable: boolean
  /**
   * How the hire is priced, so the page can say so.
   *
   * `quotedTotalMinor` is the TIME part only — a starting charge, or days at
   * a rate. For anything but `daily` it is not the final price and the page
   * must not present it as one.
   */
  pricingModel: string
  baseChargeMinor: number
  distanceRateMinor: number
  includedDistance: number
  distanceUnit: string
  /**
   * What the car is and what is fitted to it.
   *
   * `equipment` carries the stored identifiers, not labels: the browser owns
   * the wording and the glyphs (`src/features/vehicles/equipment.ts`), and an
   * identifier it has never heard of is dropped from the page rather than
   * printed raw. NONE OF THESE IS PRICED. Equipment travels with the vehicle;
   * the chargeable extras an agency hires out are optional products and do not
   * cross this boundary at all.
   */
  bodyType: string | null
  drivetrain: string | null
  luggageCapacity: number | null
  equipment: string[]
}

/**
 * The whole answer. There is deliberately no count of anything beside the list:
 * how busy an agency is on a given weekend is commercially theirs.
 */
export interface PublicBookingPage {
  agency: PublicAgency
  window: { from: string; to: string }
  vehicles: PublicVehicle[]
}

/**
 * The page: the agency, the window used, and every opted-in vehicle.
 *
 * NO UTILISATION FIGURE. The body carries a list and nothing counting it: no
 * total, no number free, no number taken. How busy an agency is on a given
 * weekend is commercially theirs, and a competitor polling this endpoint daily
 * would otherwise have a fleet-utilisation report for free.
 */
export async function serveBooking(
  deps: BookingDeps,
  query: BookingQuery,
): Promise<BookingDecision> {
  let agency: AgencyRow | null
  try {
    agency = await deps.findAgency(query.slug)
  } catch (error) {
    deps.log(`public-booking: agency lookup failed: ${describe(error)}`)
    return { status: 503, body: { error: TROUBLE } }
  }

  // Unknown slug, switched off, or winding down: one answer, byte for byte.
  if (agency === null) return { status: 404, body: { error: NOT_FOUND } }

  const now = deps.now()
  const chosen =
    query.from !== null && query.to !== null
      ? { from: query.from, to: query.to }
      : defaultWindow(agency.time_zone, now)

  const problem = windowProblem(chosen.from, chosen.to, now)
  if (problem !== null) return { status: 400, body: { error: problem } }

  let vehicles: VehicleRow[]
  try {
    vehicles = await deps.listVehicles(agency.organization_id, chosen.from, chosen.to)
  } catch (error) {
    deps.log(`public-booking: fleet read failed: ${describe(error)}`)
    return { status: 503, body: { error: TROUBLE } }
  }

  /*
   * RD-2. One call for the whole listing, and a failure here loses the
   * deposits rather than the fleet: a page showing cars without a deposit is
   * still a page, and inventing one would be worse than omitting it.
   */
  const depositByVehicle = new Map<string, number>()
  if (deps.resolveDeposits && vehicles.length > 0) {
    try {
      const rows = await deps.resolveDeposits(
        agency.organization_id,
        vehicles.map((vehicle) => vehicle.vehicle_id),
      )
      for (const row of rows) depositByVehicle.set(row.vehicle_id, Number(row.amount_minor))
    } catch (error) {
      deps.log(`public-booking: deposit resolution failed: ${describe(error)}`)
    }
  }

  const photos = vehicles.flatMap((vehicle) =>
    vehicle.image_path === null ? [] : [vehicle.image_path],
  )
  let urls = new Map<string, string>()
  try {
    if (agency.logo_path !== null || photos.length > 0) {
      urls = await deps.signImages({ logo: agency.logo_path, photos })
    }
  } catch (error) {
    // A page without photographs is still a page. Losing the images must not
    // lose the fleet.
    deps.log(`public-booking: signing images failed: ${describe(error)}`)
  }

  const publicAgency: PublicAgency = {
    name: agency.name,
    phone: agency.phone,
    logoUrl: agency.logo_path === null ? null : (urls.get(agency.logo_path) ?? null),
    timeZone: agency.time_zone,
    currency: agency.default_currency,
    acceptsRequests: agency.accepts_requests,
  }

  const page: PublicBookingPage = {
    agency: publicAgency,
    window: chosen,
    vehicles: vehicles.map((vehicle) => ({
      id: vehicle.vehicle_id,
      make: vehicle.make,
      model: vehicle.model,
      year: vehicle.model_year,
      category: vehicle.category,
      transmission: vehicle.transmission,
      fuelType: vehicle.fuel_type,
      seats: vehicle.seats,
      doors: vehicle.doors,
      imageUrl: vehicle.image_path === null ? null : (urls.get(vehicle.image_path) ?? null),
      currency: vehicle.currency,
      dailyRateMinor: Number(vehicle.daily_rate_minor),
      billableDays: vehicle.billable_days,
      quotedTotalMinor: Number(vehicle.quoted_total_minor),
      // Null when unresolved, so the page says nothing rather than guessing.
      securityDepositMinor: depositByVehicle.get(vehicle.vehicle_id) ?? null,
      isAvailable: vehicle.is_available,
      pricingModel: vehicle.pricing_model ?? 'daily',
      baseChargeMinor: Number(vehicle.base_charge_minor ?? 0),
      distanceRateMinor: Number(vehicle.distance_rate_minor ?? 0),
      includedDistance: Number(vehicle.included_distance ?? 0),
      distanceUnit: vehicle.distance_unit ?? 'km',
      bodyType: vehicle.body_type ?? null,
      drivetrain: vehicle.drivetrain ?? null,
      luggageCapacity: vehicle.luggage_capacity ?? null,
      /*
       * `?? []` rather than passing null through: the column is NOT NULL with
       * a `'{}'` default, so null here only ever means a row shape older than
       * the migration, and an empty list is what an unrecorded vehicle looks
       * like on the page either way.
       */
      equipment: vehicle.vehicle_equipment ?? [],
    })),
  }

  return { status: 200, body: page }
}

/**
 * The submission.
 *
 * The order of the checks is the order of what they cost: the free ones first,
 * then the ones that touch the database. A machine filling the honeypot never
 * reaches a query.
 */
export async function serveRequest(
  deps: BookingDeps,
  submission: RequestSubmission,
): Promise<BookingDecision> {
  const now = deps.now()

  const automation = looksAutomated({
    honeypot: submission.honeypot,
    startedAt: submission.startedAt,
    now,
  })
  if (automation.automated) {
    // Logged with its reason, answered without one: a bot that learns which
    // rule caught it is a bot that stops tripping that rule.
    deps.log(`public-booking: refused a submission (${automation.reason})`)
    return { status: 400, body: { error: BAD_DETAILS } }
  }

  const problem = windowProblem(submission.from, submission.to, now)
  if (problem !== null) return { status: 400, body: { error: problem } }

  const byAddress = checkRate(deps.rate, `ip:${deps.address}`, now, ADDRESS_RULE)
  const byEmail = checkRate(deps.rate, `email:${submission.email.toLowerCase()}`, now, EMAIL_RULE)
  // Both are counted before either is judged, so one key cannot shelter behind
  // the other being refused first.
  const limited = !byAddress.allowed ? byAddress : !byEmail.allowed ? byEmail : null
  if (limited !== null) {
    return {
      status: 429,
      body: { error: TOO_MANY, retryAfterSeconds: limited.retryAfterSeconds },
    }
  }

  let agency: AgencyRow | null
  try {
    agency = await deps.findAgency(submission.slug)
  } catch (error) {
    deps.log(`public-booking: agency lookup failed: ${describe(error)}`)
    return { status: 503, body: { error: TROUBLE } }
  }
  if (agency === null) return { status: 404, body: { error: NOT_FOUND } }
  if (!agency.accepts_requests) return { status: 409, body: { error: CLOSED_TO_REQUESTS } }

  try {
    const created = await deps.createLead({
      organizationId: agency.organization_id,
      vehicleId: submission.vehicleId,
      from: submission.from,
      to: submission.to,
      fullName: submission.fullName,
      email: submission.email,
      phone: submission.phone,
      phoneCountryCode: submission.phoneCountryCode,
      phoneE164: submission.phoneE164,
      note: submission.note,
      estimatedDistance: submission.estimatedDistance,
    })

    /*
     * Only for a lead this call created. A duplicate suppressed by
     * 20261113100800 is a double click, and somebody who pressed twice should
     * not be written to twice.
     *
     * Awaited rather than left running: an Edge Function may be frozen the
     * moment its response is returned, and an unawaited send is one that may
     * simply not happen. It cannot throw -- announce swallows its own failures
     * -- so this cannot turn a recorded request into an error on screen.
     */
    if (created.created) {
      try {
        await deps.announce(created, agency)
      } catch (error) {
        // announce is documented as never throwing, and it swallows its own
        // failures. This is here because "documented as" is not "cannot": the
        // lead is written, the renter is about to be shown their reference,
        // and no fault in a mailer may turn that into an error on screen.
        deps.log(`public-booking: announcing a lead failed: ${describe(error)}`)
      }
    }

    return { status: 201, body: { reference: created.reference } }
  } catch (error) {
    /*
     * THE DATABASE'S WORDS DO NOT REACH THE BROWSER. Its refusals name whether
     * an agency stopped paying, whether a car was withdrawn, and whether one
     * exists at all -- the agency's business, not the visitor's. The log keeps
     * the detail so an operator can tell a refusal from a fault.
     */
    deps.log(`public-booking: lead refused: ${describe(error)}`)
    return { status: 409, body: { error: UNAVAILABLE } }
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error.'
}
