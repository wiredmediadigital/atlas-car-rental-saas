/**
 * Every route in the product, in one place.
 *
 * Route strings are never written inline elsewhere — a renamed section should be
 * a one-line change here, not a search across the codebase.
 */
export const paths = {
  overview: '/',

  /** Requests from the public booking page, waiting for an answer. */
  leads: '/leads',

  rentals: '/rentals',
  rentalNew: '/rentals/new',
  /** Detail route; build with `rentalDetailPath(id)`. */
  rentalDetail: '/rentals/:rentalId',
  calendar: '/calendar',
  customers: '/customers',
  customerNew: '/customers/new',
  /** Detail route; build with `customerDetailPath(id)`. */
  customerDetail: '/customers/:customerId',

  vehicles: '/vehicles',
  vehicleNew: '/vehicles/new',
  /** Detail route; build with `vehicleDetail(id)`. */
  vehicleDetail: '/vehicles/:vehicleId',
  gpsTracking: '/gps-tracking',

  invoices: '/invoices',
  payments: '/payments',
  expenses: '/expenses',
  expenseNew: '/expenses/new',
  /** Detail route; build with `expenseDetailPath(id)`. */
  expenseDetail: '/expenses/:expenseId',
  incidents: '/incidents',
  incidentNew: '/incidents/new',
  incidentDetail: '/incidents/:incidentId',
  maintenance: '/maintenance',
  maintenanceNew: '/maintenance/new',
  maintenanceDetail: '/maintenance/:maintenanceId',
  financing: '/financing',
  financingNew: '/financing/new',
  /** Detail route; build with `financingDetailPath(id)`. */
  financingDetail: '/financing/:financingId',
  /** Draft correction; build with `financingEditPath(id)`. */
  financingEdit: '/financing/:financingId/edit',
  reports: '/reports',

  notifications: '/notifications',
  team: '/team',
  billing: '/billing',
  billingReturn: '/billing/return',
  settings: '/settings',

  /** The Help Centre index. Public, like everything under `/help`. */
  help: '/help',
  /** A help article; build with `helpArticlePath(slug)`. */
  helpArticle: '/help/:slug',

  /**
   * The legal documents. Public and reachable without a session — a payment
   * provider or a buyer's procurement check opens these while signed out, and
   * a policy behind a sign-in wall is the same as no policy.
   */
  privacy: '/privacy',
  terms: '/terms',
  /**
   * The processor terms. Its own address because an agency's lawyer asks for
   * this document by name, and sending them a page anchor inside the terms
   * reads as though we do not have one.
   */
  dataProcessing: '/data-processing',

  /** English country marketing page; only published registry entries render. */
  marketingCountry: '/car-rental-software/:countrySlug',
  /** Future approved localized country page; language and country stay distinct. */
  marketingLocalizedCountry: '/:languageCode/car-rental-software/:countrySlug',
  /** Local compatibility path for the proposed vehicle-rental canonical migration. */
  marketingVehicleCountry: '/vehicle-rental-software/:countrySlug',
  marketingLocalizedVehicleCountry: '/:languageCode/vehicle-rental-software/:countrySlug',

  /**
   * An agency's public booking page, linked from their own website. Public in
   * the strongest sense in this product: no session, no workspace and no second
   * factor, because the visitor has never heard of Pevvy. Build with
   * `bookingPath(slug)`.
   */
  booking: '/book/:slug',

  signIn: '/sign-in',
  /** Two-factor set-up: scan a code, then save the recovery codes. */
  enrollFactor: '/sign-in/set-up',
  /** Two-factor challenge: the code from the authenticator app. */
  challengeFactor: '/sign-in/verify',
  /** For someone who has lost their authenticator: spend a recovery code. */
  recoverFactor: '/sign-in/recover',
  signUp: '/sign-up',
  forgotPassword: '/forgot-password',
  resetPassword: '/auth/reset-password',
  authCallback: '/auth/callback',
  confirmEmail: '/confirm-email',
  /** Carries its token in the URL fragment, never the query string. */
  acceptInvite: '/accept-invite',
  createAgency: '/welcome',
} as const

export type AppPath = (typeof paths)[keyof typeof paths]

export function vehicleDetailPath(vehicleId: string): string {
  return `/vehicles/${vehicleId}`
}

export function customerDetailPath(customerId: string): string {
  return `/customers/${customerId}`
}

export function rentalDetailPath(rentalId: string): string {
  return `/rentals/${rentalId}`
}

export function expenseDetailPath(expenseId: string): string {
  return `/expenses/${expenseId}`
}

export function incidentDetailPath(incidentId: string): string {
  return `/incidents/${incidentId}`
}

export function maintenanceDetailPath(maintenanceId: string): string {
  return `/maintenance/${maintenanceId}`
}

export function financingDetailPath(agreementId: string): string {
  return `/financing/${agreementId}`
}

export function financingEditPath(agreementId: string): string {
  return `/financing/${agreementId}/edit`
}

export function helpArticlePath(slug: string): string {
  return `/help/${slug}`
}

export function bookingPath(slug: string): string {
  return `/book/${slug}`
}
