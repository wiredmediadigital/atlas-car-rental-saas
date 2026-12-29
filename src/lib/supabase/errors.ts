/**
 * Turns database and auth failures into messages a rental agency can act on.
 *
 * Raw Postgres text ("new row violates row-level security policy for table
 * \"vehicles\"") is precise and useless to the person at the front desk. Every
 * constraint this schema can realistically trip is named here and given a
 * sentence that says what happened and what to do.
 */

export type AppErrorKind =
  | 'auth'
  | 'permission'
  | 'validation'
  | 'conflict'
  | 'notFound'
  | 'network'
  | 'configuration'
  | 'unknown'

/**
 * A failure with a message that is safe and useful to show a person.
 *
 * A real Error subclass, not a plain object: these values are thrown, and a
 * thrown non-Error loses its stack trace and defeats `instanceof` checks in
 * every handler downstream.
 */
export class AppError extends Error {
  readonly kind: AppErrorKind
  /**
   * Postgres SQLSTATE or provider error code, kept for logging and support. For a
   * refusal from the billing Edge Function it is that function's error category
   * (`over_target_limit`, `plan_change_unavailable`, ...).
   */
  readonly code: string | undefined
  /** Structured facts the server attached to a refusal, when it attached any. */
  readonly detail: Readonly<Record<string, unknown>> | undefined
  /**
   * The form field this refusal belongs on, when it belongs on one.
   *
   * UAT-002. A refusal from the database used to arrive as a sentence at the
   * top of the page — "Those pricing figures do not go together" — above a
   * form of thirty boxes with none of them marked. The person was told that
   * something was wrong and not where, which is the difference between an
   * error and an instruction.
   *
   * A constraint almost always knows which field it is about. This carries
   * that across so the screen can put the sentence on the box. The name is the
   * FORM field's, not the column's, because the form is what has to act on it.
   */
  readonly field: string | undefined

  constructor(
    kind: AppErrorKind,
    message: string,
    options: {
      code?: string | undefined
      detail?: Readonly<Record<string, unknown>> | undefined
      field?: string | undefined
      cause?: unknown
    } = {},
  ) {
    super(message, { cause: options.cause })
    this.name = 'AppError'
    this.kind = kind
    this.code = options.code
    this.detail = options.detail
    this.field = options.field
  }
}

interface PostgresLikeError {
  message: string
  code?: string
  details?: string | null
  hint?: string | null
}

function isPostgresLikeError(error: unknown): error is PostgresLikeError {
  return (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  )
}

/**
 * Constraint-specific messages. Matched against the raw error text, which
 * includes the constraint or index name for integrity violations.
 *
 * The fourth element, where an entry has one, is the FORM FIELD the refusal
 * belongs on — see `AppError.field`. Most refusals are about the record rather
 * than about one box, and those leave it off and stay a page-level message.
 */
const CONSTRAINT_MESSAGES: ReadonlyArray<
  readonly [RegExp, string, AppErrorKind] | readonly [RegExp, string, AppErrorKind, string]
> = [
  /*
   * Protection lifecycle refusals.
   *
   * THE SAME DEFECT, A THIRD TIME. The Wave 2 comment below and the MP-026
   * DR-D comment further down both record it: the database raises a finished
   * sentence, nothing here matches it, and the SQLSTATE fallback answers
   * instead -- "Some of the values entered are not valid. Check the highlighted
   * fields." over a dialog with no field highlighted and nothing mistyped.
   *
   * Two of these were unmapped for a reason worth naming on its own: the
   * sentence moved and the pattern did not follow it. 20261224100000 rewrote
   * the removal refusal from "locked after rental commencement" to "locked
   * after the vehicle has been handed over" when commitment stopped following
   * the clock and started following actual handover; the pattern here went on
   * matching the retired wording, and the test went on asserting it. Green,
   * over a live defect. `errors.test.ts` now reads the migration tree and
   * fails when any protection sentence raised there has no entry here, so the
   * next time one moves, a test says so instead of a desk.
   *
   * These say what the lifecycle rule is. None of them repeats why the
   * database phrased it that way, and none says anything about another agency,
   * another rental or another customer.
   */
  [
    /full-duration protection is locked after rental commencement|full-duration protection is locked after the vehicle has been handed over/i,
    'Protection cannot be removed once the vehicle has been handed over. A manager can correct a charge that was posted in error.',
    'conflict',
  ],
  [
    /protection can only be selected before rental commencement|protection must be accepted before rental commencement|insurance charges must be agreed before rental commencement/i,
    'Protection has to be agreed before the vehicle is handed over, so it can no longer be added to this rental.',
    'conflict',
  ],
  [
    /insurance charges must cover the full rental duration at the recorded daily price/i,
    'A protection charge has to cover the whole rental at its daily price. Add it as a protection product so the duration and the price are set for you.',
    'validation',
  ],
  [
    /the optional product service period was not established/i,
    'This product could not be priced for this rental. Refresh the rental and add it again.',
    'conflict',
  ],
  [
    /an existing protection charge has no frozen duration and tax attribution/i,
    'The protection on this rental was recorded before its duration and tax were kept with the charge, so it cannot be changed safely. Ask a manager to review the original contract.',
    'conflict',
  ],
  [
    /insurance products must (?:use|remain) full-duration protection|insurance protection must use full-duration, per-day pricing|full-duration protection must use per-day pricing/i,
    'A protection product is priced per day and covers the whole rental. Set its lifecycle to full-duration protection and its pricing to per day.',
    'validation',
  ],
  [
    /already has protection\. remove the protection it has before adding a different one/i,
    'This rental already has protection. Remove the protection it has before adding a different package.',
    'conflict',
  ],
  [
    /already has protection\. remove the protection it has before recording a different decision/i,
    'Protection is on this rental, so it is already accepted. Remove it before recording a different decision.',
    'conflict',
  ],
  [
    /record the protection decision before handing the vehicle over/i,
    'Record whether the customer is taking protection before handing the vehicle over.',
    'validation',
  ],
  [
    /the protection decision history is append-only/i,
    'The record of what the customer decided about protection cannot be edited or deleted. Record the new decision on the rental instead — the history keeps every earlier one, so a correction is added rather than overwritten.',
    'conflict',
  ],
  [
    /a protection decision can only be recorded before the vehicle is handed over/i,
    'The protection decision is settled once the vehicle has been handed over and can no longer be changed.',
    'conflict',
  ],
  [
    /protection acceptance is recorded by adding the protection product/i,
    'Add the protection product to the rental to record that the customer accepted it.',
    'validation',
  ],
  [
    /choose a supported protection decision/i,
    'Choose whether the customer declined protection, or that none applies to this rental.',
    'validation',
  ],
  [
    /that protection package is not available in this agency/i,
    'That protection package is no longer available. Refresh the page and choose again.',
    'conflict',
  ],
  [
    /the protection decision follows the protection recorded on this rental/i,
    'The protection decision follows the protection on the rental. Record it from the rental rather than by editing this field.',
    'permission',
  ],
  [
    /a protection classification belongs on a full-duration protection product/i,
    'Only a full-duration protection product can carry a protection classification. Change the product lifecycle first.',
    'validation',
    'lifecycleClass',
  ],
  [
    /choose a supported protection classification/i,
    'Choose one of the listed protection classifications.',
    'validation',
    'protectionClassification',
  ],
  [
    /enter a customer excess of zero or more/i,
    'Enter a customer excess of zero or more.',
    'validation',
    'customerExcessMinor',
  ],
  [
    /keep the coverage conditions and exclusions under 2000 characters/i,
    'Keep the coverage conditions and the exclusions under 2000 characters each.',
    'validation',
  ],
  [
    /enter a display position of zero or more/i,
    'Enter a display position of zero or more.',
    'validation',
    'displayOrder',
  ],
  [
    /those vehicles are not all in this agency fleet/i,
    'Some of those vehicles are not in this agency fleet. Refresh the fleet list and choose again.',
    'conflict',
  ],
  [
    /optional product is committed because its service has begun/i,
    'This product is committed and cannot be removed after service has started.',
    'conflict',
  ],
  [
    /only a manager may correct a charge/i,
    'Only a manager with charge-correction access can reverse this charge.',
    'permission',
  ],
  /*
   * W2-F04. Domain refusals the schema raises with SQLSTATE 42501.
   *
   * The pass-through below now keeps each of these sentences, but 42501 means
   * `permission` there, and none of these is a permission problem: they are a
   * closed rental, a configuration fault or a record in another agency. The
   * kind drives tone and placement on the screen, so each one is named here to
   * correct it. The server's own wording is kept wherever it was already right.
   */
  [
    /one or more selected taxes are invalid, archived or belong to another agency/i,
    'One or more of the taxes on this item is archived or no longer available. Open the item and replace the archived tax with an active one, or set the item to carry no tax.',
    'validation',
  ],
  [
    /the distance unit cannot be changed once readings exist/i,
    'The distance unit cannot be changed now. This agency already has odometer readings, service thresholds or costs recorded in its current unit, and Pevvy stores those as plain numbers rather than converting between kilometres and miles — so changing it would make every one of them mean something different. Rentals already agreed keep the unit they were agreed under and are unaffected.',
    'conflict',
  ],
  [
    /this rental is closed; no optional products can be added/i,
    'This rental is closed, so no products can be added to it.',
    'conflict',
  ],
  [
    /this rental is closed; post no more charges/i,
    'This rental is closed, so no further charges can be posted to it.',
    'conflict',
  ],
  [
    /optional product is not in this agency/i,
    'That product is not in this agency. Refresh the product list and choose again.',
    'notFound',
  ],
  [
    /this charge is part of a committed rental/i,
    'This charge belongs to a committed rental. Its amount and tax treatment cannot be changed — post a reversal instead.',
    'conflict',
  ],
  [
    /tax transaction setup is (server-controlled|immutable)/i,
    'The tax treatment of a charge is set when the charge is posted and cannot be edited afterwards.',
    'conflict',
  ],
  [
    /a deposit deduction is recorded by applying the deposit, not by writing a payment/i,
    'Record a deposit deduction by applying the deposit to a charge, not by entering a payment.',
    'validation',
  ],
  [
    /resolve active maintenance before returning this vehicle to service/i,
    'This vehicle has maintenance still open. Close or cancel the maintenance record before returning it to service.',
    'conflict',
  ],
  [
    /this charge kind is posted by the rental workflow|the hire and distance charges are posted by pevvy/i,
    'This kind of charge is posted by the rental workflow itself and cannot be added by hand.',
    'conflict',
  ],
  [
    /that booking request could not be found/i,
    'That booking request could not be found in this agency.',
    'notFound',
  ],
  /* MP-026 invoice lifecycle conflicts. */
  [
    /historical tax attribution unavailable/i,
    'Historical tax attribution unavailable. Reconcile earlier credits against original evidence before correcting this invoice.',
    'conflict',
  ],
  [
    /credit exceeds the remaining net|credit exceeds the remaining creditable/i,
    'Credit exceeds the remaining amount. Review the line balance and enter a smaller net credit.',
    'validation',
  ],
  [
    /invoice credits changed|request key belongs/i,
    'Invoice credits changed. Refresh the invoice and review the remaining amounts.',
    'conflict',
  ],
  [
    /credit access denied/i,
    'Check manager and billing permissions before issuing a credit.',
    'validation',
  ],
  [
    /positive net amount|select only lines/i,
    'Select original charges and enter a positive net amount for each.',
    'validation',
  ],
  [
    /partial multi-tax credit|gross amount cannot be matched/i,
    'Select the original charges and enter a net credit for each.',
    'validation',
  ],
  [
    /line allocation unavailable|original tax basis needs review/i,
    'Line allocation unavailable. Review the original invoice for a full correction.',
    'validation',
  ],
  [
    /rental_line_items_one_reversal/i,
    'This charge was already reversed. Refresh the rental before continuing.',
    'conflict',
  ],
  [
    /an invoice already exists for this rental/i,
    'An invoice already exists for this rental. Open the existing invoice, or replace it if the rental charges have changed.',
    'conflict',
  ],
  [
    /already been partially or fully paid and cannot be voided/i,
    'This invoice has already been partially or fully paid and cannot be voided. Use a credit note to make an eligible correction.',
    'conflict',
  ],
  [
    /already been fully credited/i,
    'This invoice has already been fully credited. No further credit or Void action is available.',
    'conflict',
  ],
  [
    /requested credit exceeds the remaining creditable amount/i,
    'The requested credit exceeds the remaining creditable amount.',
    'validation',
    'amount',
  ],
  [
    /active payment allocation and cannot be voided/i,
    'This invoice has an active payment allocation and cannot be voided.',
    'conflict',
  ],
  [
    /credit notes cannot be voided/i,
    'Credit notes cannot be voided through the ordinary invoice action.',
    'conflict',
  ],
  /*
   * Flexible pricing (WP5A).
   *
   * All three are check constraints, so without an entry here the generic
   * 23514 fallback answers "some of the values entered are not valid" — which
   * for the booking one in particular sends somebody hunting through a vehicle
   * form for a typo that is not there. The constraint is the boundary; these
   * are the sentences that explain it.
   */
  [
    /vehicles_public_booking_daily_only/i,
    'This vehicle is hired by distance, and the public booking page can only quote a daily rate. Switch it to a daily rate, or leave it off the booking page.',
    'validation',
    'publicBookingEnabled',
  ],
  /*
   * UAT-002 is this entry, and what it used to say.
   *
   * It read "Those pricing figures do not go together. Each pricing model uses
   * only its own fields — a daily rate or a starting charge, not both." —
   * printed at the top of the page, naming no field, in the vocabulary of the
   * five-model architecture the owner has since withdrawn. Somebody meeting it
   * had to work out which of four pricing boxes the database meant, in terms
   * that no longer appear anywhere on their screen.
   *
   * It now names the field it is about, and says it in the words of the
   * simplified configuration. It should be unreachable from the vehicle form,
   * because a configuration is derived there rather than chosen — if it
   * appears, something sent a shape the form cannot produce, and the sentence
   * has to be good enough for that day too.
   */
  [
    /vehicles_pricing_model_shape/i,
    'The distance terms on this vehicle do not go together. Set the daily rate, then either leave distance unlimited or give both an allowance and a charge for each unit beyond it.',
    'validation',
    'excessRate',
  ],
  [
    /rentals_pricing_model_shape/i,
    'The agreed pricing on this contract does not add up. A hire is priced per day, with distance either unlimited or charged beyond its allowance.',
    'validation',
  ],
  /*
   * The withdrawal guard (20261205100100). Raised when something tries to
   * CREATE a vehicle or a booking on one of the two starting-charge models the
   * owner withdrew. Existing contracts on those models are untouched, so the
   * sentence has to be about what is being made, not about what exists.
   */
  [
    /starting-charge pricing has been withdrawn/i,
    'Starting-charge pricing has been withdrawn. Price this vehicle per day: distance is either unlimited, or charged beyond the allowance you set.',
    'validation',
    'dailyRate',
  ],
  /*
   * Booking requests (20261113100500).
   *
   * These four sentences are raised by public.convert_booking_lead, and they
   * are matched here because without them the SQLSTATE mapping below answers
   * for them: 42501 becomes "You do not have permission to do that", which is
   * untrue of an agency whose billing has lapsed and of a request somebody
   * else converted a second earlier, and sends staff looking in the wrong
   * place. The database wrote the right sentence; this lets it through.
   */
  [
    /no longer free for those dates/i,
    'That vehicle is no longer free for those dates. Somebody may have booked it since the request arrived.',
    'conflict',
  ],
  [
    /already been converted/i,
    'That booking request has already been converted into a rental.',
    'conflict',
  ],
  [
    /that vehicle is no longer in the fleet/i,
    'That vehicle is no longer in the fleet, so this request cannot be converted.',
    'notFound',
  ],
  [/booking request could not be found/i, 'That booking request could not be found.', 'notFound'],
  /*
   * Wave 2 commercial refusals (20270103100000 … 20270112100000).
   *
   * The same defect as the booking block above, found again across the deposit
   * policy, customer eligibility and phone identity work: the database raises a
   * precise sentence, nothing matches it here, and the SQLSTATE fallback answers
   * instead. A desk told to collect a deposit before handing over a car was
   * reading "Some of the values entered are not valid. Check the highlighted
   * fields" (23514) over a form with nothing highlighted, and every eligibility
   * refusal — a Do not rent customer, a Restricted customer awaiting manager
   * approval, a reinstatement only an owner may make — arrived as 42501's "You
   * do not have permission to do that", which is untrue of all three.
   *
   * WHAT THESE SENTENCES MAY NOT CARRY. Eligibility history is management-only
   * by RLS, so no message here repeats a recorded reason, a confidential
   * management explanation, a customer's details or anything about another
   * agency. The database does not put them in these sentences and neither does
   * this layer: every message below is written here, not echoed, and says only
   * what the person in front of the screen has to do next. Anything
   * unrecognised keeps the generic fallback, which is the safe end of the
   * trade.
   *
   * Nor may they accuse. Editing a legacy customer whose telephone predates
   * country-qualified identity is ordinary work, not a mistake, and the phone
   * entries say where a number is validated rather than suggesting the person
   * got one wrong.
   */
  [
    /collect the full required deposit before handing over the vehicle/i,
    'Collect the full required deposit before handing the vehicle over. The deposit panel shows what is required, what is available and what is still outstanding.',
    'validation',
  ],
  [
    /the deposit requirement cannot be changed after handover or outside a confirmed reservation/i,
    'The deposit requirement can only be changed on a confirmed reservation, before the vehicle is handed over.',
    'conflict',
  ],
  [
    /use the authorized deposit adjustment action and provide a reason/i,
    'Change the deposit requirement through "Change deposit requirement", which records the manager and the reason with it.',
    'permission',
  ],
  [
    /the deposit requirement can only be adjusted on a confirmed reservation before checkout/i,
    'The deposit requirement can only be adjusted on a confirmed reservation, before checkout.',
    'conflict',
  ],
  [
    /enter a non-negative deposit amount within the supported monetary limit/i,
    'Enter a deposit amount of zero or more, within the supported range.',
    'validation',
  ],
  [
    /select waive only when setting the requirement to zero/i,
    'Waiving a deposit sets the requirement to zero. Either waive it or enter the new amount, not both.',
    'validation',
  ],
  [
    /the deposit requirement already has that amount/i,
    'The deposit requirement is already that amount.',
    'validation',
  ],
  [
    /provide a reason between 3 and 1000 characters/i,
    'Give a reason of at least three characters, and no more than 1000.',
    'validation',
    'reason',
  ],
  [
    /use the authorized customer eligibility action to change this status/i,
    'Rental eligibility is changed from the customer’s eligibility panel, which records who decided and why.',
    'permission',
  ],
  [
    /customer eligibility must start as can rent/i,
    'A new customer starts as Can rent. Change the status afterwards from the eligibility panel.',
    'validation',
  ],
  [
    /manager access is required to change customer eligibility/i,
    'Only a manager, administrator or owner can change rental eligibility.',
    'permission',
  ],
  [
    /use the reinstatement action to restore can rent status/i,
    'Use "Reinstate customer" to restore Can rent.',
    'validation',
  ],
  [
    /a do not rent status can only be changed by an owner or agency admin/i,
    'Only an owner or agency administrator can change a Do not rent status, and only by reinstating the customer.',
    'permission',
  ],
  [
    /owner or agency admin access is required to set do not rent/i,
    'Only an owner or agency administrator can set Do not rent.',
    'permission',
  ],
  [
    /only an owner or agency admin may reinstate a do not rent customer/i,
    'Only an owner or agency administrator can reinstate a Do not rent customer.',
    'permission',
  ],
  [
    /manager access is required to reinstate this customer/i,
    'Only a manager, administrator or owner can reinstate a customer.',
    'permission',
  ],
  [
    /select a reason category and record a reinstatement reason/i,
    'Choose a reason category and write a reinstatement reason. Both are kept in the management record.',
    'validation',
    'reason',
  ],
  [
    /select a reason category and record a reason/i,
    'Choose a reason category and write a reason. Both are kept in the management record.',
    'validation',
    'reason',
  ],
  [
    /related rental not found in this agency/i,
    'That related rental is not in this agency. Choose another, or leave it blank.',
    'notFound',
  ],
  [
    /related incident not found in this agency/i,
    'That related incident is not in this agency. Choose another, or leave it blank.',
    'notFound',
  ],
  [
    /customer is already marked can rent/i,
    'This customer is already marked Can rent.',
    'validation',
  ],
  [
    /a draft, reserved, or active rental is required/i,
    'An approval can only be recorded against a draft, reserved or active rental.',
    'validation',
  ],
  [
    /manager access is required to approve a restricted customer commitment/i,
    'Only a manager, administrator or owner can approve a Restricted customer for a rental.',
    'permission',
  ],
  [
    /only a restricted customer requires commitment approval/i,
    'Only a Restricted customer needs a commitment approval.',
    'validation',
  ],
  [
    /record the reason for approving this restricted customer commitment/i,
    'Write the reason for approving this Restricted customer. It is kept in the management record.',
    'validation',
    'reason',
  ],
  [
    /a manager approval is already recorded for this customer and rental/i,
    'A manager approval is already recorded for this customer on this rental. Confirm the rental to use it.',
    'conflict',
  ],
  [
    /a manager or higher must provide a reason to approve this restricted customer/i,
    'A manager must give a reason to approve this Restricted customer for a new rental.',
    'permission',
  ],
  [
    /manager approval is required for this restricted customer/i,
    'This customer is Restricted. A manager must approve the commitment before the rental is confirmed.',
    'permission',
  ],
  [
    /an approval reason is accepted only for a restricted customer/i,
    'An approval reason applies only to a Restricted customer.',
    'validation',
  ],
  [
    /marked do not rent/i,
    'This customer is marked Do not rent. An owner or agency administrator must reinstate them before a new rental commitment.',
    'permission',
  ],
  [
    /this customer has an eligibility record\. archive the profile/i,
    'This customer has eligibility history, which is kept. Archive the profile instead of deleting it.',
    'conflict',
  ],
  [
    /phone identity must be validated through the customer workflow/i,
    'Telephone details are saved through the customer form, which checks the number against the country chosen for it.',
    'permission',
  ],
  [
    /booking telephone identity must be validated through the approved booking workflow/i,
    'Booking telephone details are saved through the booking form, which checks the number against the country chosen for it.',
    'permission',
  ],
  [
    /a country-qualified phone is required for a new customer/i,
    'A new customer needs a telephone number and the country it belongs to. Existing records can be edited without one.',
    'validation',
    'phone',
  ],
  [
    /a validated country-qualified telephone is required to create a new customer/i,
    'Creating a customer from this request needs a telephone number with its country. Select an existing customer instead, or have the number validated first.',
    'validation',
  ],
  /*
   * The bulk import authorization (20270113100000). A customer imported from a
   * spreadsheet has no country-qualified telephone identity, which is the one
   * exception to a rule the rest of the product enforces everywhere, and the
   * exception is now an explicit, reasoned, time-boxed manager authorization.
   *
   * This refusal in particular must NOT read as a data problem. "A
   * country-qualified phone is required" on its own would send the person back
   * to their spreadsheet to add telephone numbers they do not have, when what
   * is actually missing is a manager.
   */
  [
    /have a manager authorize a customer import/i,
    'Importing a customer list without telephone numbers needs a manager’s authorization. A manager, administrator or owner has to run the import themselves.',
    'permission',
  ],
  [
    /only a manager can authorize a customer import/i,
    'Only a manager, administrator or owner can authorize a customer import.',
    'permission',
  ],
  [
    /give a reason between 3 and 500 characters for this import/i,
    'Give a reason for this import, between three and 500 characters. It is kept with the authorization.',
    'validation',
    'reason',
  ],
  [
    /an import authorization lasts between 1 and 480 minutes/i,
    'An import authorization can last between one minute and eight hours.',
    'validation',
  ],
  [
    /that customer import authorization was not found/i,
    'That import authorization could not be found. It may have been closed already, or it belongs to somebody else.',
    'notFound',
  ],
  [
    /a valid country-qualified phone number is required/i,
    'Enter a telephone number and choose the country it belongs to.',
    'validation',
    'phone',
  ],
  [
    /choose a valid phone country/i,
    'Choose the country this telephone number belongs to.',
    'validation',
    'phoneCountryCode',
  ],
  [
    /a separate-person decision needs a supported match and a reason/i,
    'Each separate-person decision needs the customer it refers to and a short reason.',
    'validation',
  ],
  [
    /a contact match changed|a separate-person decision no longer matches/i,
    'The matching customers changed while this was open. Refresh the customer check and review the matches again.',
    'conflict',
  ],
  [
    /a possible customer match needs review/i,
    'A possible match needs review. Select the existing customer, or record why this is a different person.',
    'validation',
  ],
  [
    /different-person decisions apply only when creating a separate customer/i,
    'Separate-person decisions apply only while a new customer is being created. Clear them to use the existing customer.',
    'validation',
  ],
  [
    /review customer identity matches before conversion/i,
    'Review the possible customer matches before converting this request.',
    'validation',
  ],
  [
    /multiple active taxes; select the applicable taxes/i,
    'This agency has more than one active tax. Choose which taxes apply before converting this request.',
    'validation',
  ],
  [
    /sign in with an agency account to convert this request/i,
    'Sign in with an agency account to convert this request.',
    'auth',
  ],
  [/a verified staff session is required/i, 'Verify your second factor, then try again.', 'auth'],
  [
    /you do not have permission to import customers/i,
    'Your role cannot import customers into this agency.',
    'permission',
  ],
  [
    /you do not have permission to add customers/i,
    'Your role cannot add customers to this agency.',
    'permission',
  ],
  [
    /you do not have permission to edit customers/i,
    'Your role cannot edit customers in this agency.',
    'permission',
  ],
  [/customer (?:was )?not found/i, 'That customer could not be found in this agency.', 'notFound'],
  [/\brental not found\./i, 'That rental could not be found in this agency.', 'notFound'],
  [
    /rentals_no_vehicle_overlap/i,
    'This vehicle is already committed to another contract that overlaps these dates. Choose a different vehicle or adjust the period.',
    'conflict',
  ],
  [
    /vehicles_plate_unique_idx/i,
    'A vehicle with this registration plate is already in your fleet.',
    'conflict',
  ],
  [/vehicles_vin_unique_idx/i, 'A vehicle with this VIN is already in your fleet.', 'conflict'],
  [
    /rentals_reference_unique/i,
    'That contract reference is already in use. Refresh and try again.',
    'conflict',
  ],
  [
    /organization_members_unique_membership/i,
    'This person is already a member of your agency.',
    'conflict',
  ],
  [
    /organizations_slug_key/i,
    'Could not generate a unique address for that agency name. Try a slightly different name.',
    'conflict',
  ],
  [
    /rentals_period_valid/i,
    'The return date and time must be after the pick-up date and time.',
    'validation',
  ],
  [
    /rentals_odometer_progression/i,
    'The return odometer reading cannot be lower than the reading at pick-up.',
    'validation',
  ],
  [
    /rentals_discount_within_charges/i,
    'The discount cannot be larger than the total charges.',
    'validation',
  ],
  [
    /customers_name_present/i,
    'Enter a name: individuals need a first and last name, companies need a company name.',
    'validation',
  ],
  [
    /customers_license_period_valid/i,
    'The driving licence expiry date must be after its issue date.',
    'validation',
  ],
  [
    /does not match the contract currency/i,
    'This payment is in a different currency from the contract. Record it in the contract currency.',
    'validation',
  ],
  [
    /at least one active owner/i,
    'Every agency must keep at least one active owner. Promote another member to owner first.',
    'validation',
  ],
  [
    /cannot change your own role/i,
    'You cannot change your own role. Ask another owner or administrator to make the change.',
    'permission',
  ],
  [
    /only an owner can (add|remove) another owner|only an owner can grant or revoke/i,
    'Only an owner can manage other owners.',
    'permission',
  ],
  [
    /organizations_time_zone_check|is_valid_time_zone/i,
    'That is not a recognised time zone. Pick one from the list.',
    'validation',
  ],
  [
    /currency_code_format|value for domain public\.currency_code/i,
    'Enter a valid three-letter currency code, such as USD or EUR.',
    'validation',
  ],
  [
    /country_code_format|value for domain public\.country_code/i,
    'Enter a valid two-letter country code.',
    'validation',
  ],
  [
    /email_address_format|value for domain public\.email_address/i,
    'Enter a valid email address.',
    'validation',
  ],
  [
    /not a member of this organization/i,
    'You no longer have access to this agency. Sign out and back in, or ask an administrator.',
    'permission',
  ],

  /*
   * The read-only wind-down.
   *
   * Raised as 42501 by app.billing_require_write, so without this the generic
   * "You do not have permission to do that" would appear — which is true but
   * tells somebody nothing about why, or what to do, or that their own records
   * are all still there. The database's sentence is deliberately stable; see
   * 20261103100000_billing_restricted_access.sql.
   *
   * Only the FUNCTION paths reach here. A write blocked by an RLS policy
   * instead says "new row violates row-level security policy", or silently
   * affects no rows, which is why the interface disables these actions rather
   * than relying on the error at all.
   */
  [
    /no active subscription, so its records are read-only/i,
    'This agency has no active subscription, so its records are read-only. Existing records can still be opened and exported. An owner can restart the subscription from Billing.',
    'permission',
  ],

  /*
   * Account closure.
   *
   * app.require_write raises this sentence, as 42501, for an agency whose
   * closure has been requested or begun. It is NOT the billing sentence above,
   * and must not be folded into it: "no active subscription" would be untrue of
   * an agency that is paying, and "restart the subscription" would send an
   * owner to a page that cannot help. Like the billing one, the database's
   * wording is deliberately stable (20261108100000_account_closure_state.sql).
   *
   * The same applies to the three refusals the closure actions themselves give
   * (20261108100100_account_closure_actions.sql). The 55000 ones have no
   * SQLSTATE fallback, so unmatched they would read "Something went wrong".
   */
  [
    /closed or closing, so its records are read-only/i,
    'This agency has been suspended for closure, so its records are read-only. Everything already recorded can still be opened and exported. An owner or administrator can restore the agency until it is deleted.',
    'permission',
  ],
  [
    /only an owner can close an agency/i,
    'Only an owner can close an agency. An owner or administrator can restore one.',
    'permission',
  ],
  [
    /only an owner or an administrator can restore/i,
    'Only an owner or an administrator can restore an agency.',
    'permission',
  ],
  [
    /already closed or closing/i,
    'This agency is already closing. Refresh the page to see its current status.',
    'conflict',
  ],
  [
    /purge of this agency has started/i,
    'The purge has started, so this agency can no longer be restored. Its data is being deleted.',
    'conflict',
  ],
  [
    /not closing, so there is nothing to restore/i,
    'This agency is not closing, so there is nothing to restore. Refresh the page to see its current status.',
    'conflict',
  ],

  // The rental lifecycle raises 23514 with wording written for the front desk.
  // Without these, the generic check-constraint fallback would replace a clear
  // sentence with "some of the values entered are not valid".
  [
    /a draft can only be confirmed or cancelled/i,
    'Only a draft can be confirmed. Refresh the page to see the current status.',
    'conflict',
  ],
  [
    /a reservation can only be checked out or cancelled/i,
    'This reservation has already moved on. Refresh the page to see its current status.',
    'conflict',
  ],
  [
    /must be returned and completed/i,
    'The vehicle is out with the customer. Record the return instead of cancelling.',
    'conflict',
  ],
  [/cannot change status again/i, 'This rental is closed and cannot be changed.', 'conflict'],
  [
    /name the primary driver/i,
    'Name the primary driver before confirming this reservation.',
    'validation',
  ],
  [
    /below the vehicle's recorded mileage/i,
    'That odometer reading is below the vehicle’s recorded mileage. Correct the vehicle’s odometer first if it is wrong.',
    'validation',
  ],
  [
    /below the reading at hand-over/i,
    'The return reading cannot be lower than the reading at pick-up.',
    'validation',
  ],
  [
    /record the (pick-up time|odometer reading|vehicle's return|the return)/i,
    'Record the odometer reading before continuing.',
    'validation',
  ],
  [
    // Matches both phrasings on purpose. 20261107100100 dropped "or retain it"
    // because no retain action exists, but a browser can be talking to a
    // project that has not had that migration applied yet, and an unmatched
    // pattern here would put the raw SQL text in front of the user.
    /is still held\. refund/i,
    'A deposit is still being held on this contract. Refund it before completing the rental.',
    'validation',
  ],
  [
    /is held as a deposit on this contract/i,
    'You cannot refund more than the deposit being held.',
    'validation',
  ],

  /*
   * Security deposits (WP5: 20261129100000 onwards, and 20261130100000).
   *
   * Every one of these is raised with errcode 23514 and a sentence already
   * written for the front desk. Without an entry here the generic fallback
   * answers all of them with "some of the values entered are not valid" --
   * which, for a refund refused because that money is promised to the customer
   * under a standing authorization, points the operator at the form when the
   * problem is on the contract.
   *
   * The figures are deliberately not repeated. The panel shows them, the
   * dialogs check against them before sending anything, and these are the
   * backstop for the case where the browser's copy had already gone stale.
   */
  /*
   * Reversing a charge that deposit money has been applied to.
   *
   * The database already says this in a sentence written for the desk, with
   * the figure in it -- and the generic 23514 fallback was answering with
   * "some of the values entered are not valid", which sends an operator to
   * inspect a form where nothing is wrong. The amount is not repeated here
   * because this message has no currency to format it with; the Charges panel
   * shows it, in the agency's own currency, before the attempt is made.
   */
  [
    /has been applied to that charge/i,
    'Deposit money has been applied to this charge, so it cannot be reversed yet. Reverse the deposit deduction first — that puts the money back on the deposit — and then reverse the charge.',
    'conflict',
  ],
  [
    /left to settle from the deposit/i,
    'That is more than is left to settle on this charge from the deposit. A deposit cannot pay more of a charge than the charge is worth.',
    'validation',
  ],
  [
    /is outstanding on this contract/i,
    'That is more than the rental still owes. A deposit cannot settle more than the outstanding balance.',
    'validation',
  ],
  [
    /already authorized for release/i,
    'Part of this deposit is already authorized to be returned. Record that payment against the authorization instead of refunding it separately.',
    'conflict',
  ],
  [
    /is available to refund/i,
    'Less of the deposit is available than you entered. Some of it has been applied to charges, already returned, or authorized for return.',
    'validation',
  ],
  [
    /is available from the deposit on this contract/i,
    'Less of the deposit is available than you entered. Some of it has been applied to charges, already returned, or authorized for return.',
    'validation',
  ],
  [
    /release has already been paid/i,
    'That authorized return has already been paid. Refresh the page to see where the deposit stands.',
    'conflict',
  ],
  [
    /release (was|has already been) cancelled/i,
    'That authorized return was cancelled. Authorize a new one if money is still to go back.',
    'conflict',
  ],
  [
    /deduction is reversed as a whole/i,
    'A deposit deduction is reversed as a whole, not one side at a time. Use Reverse deduction on the entry itself.',
    'conflict',
  ],
  [
    /deduction has already been reversed/i,
    'That deduction has already been reversed. Refresh the page to see the current entries.',
    'conflict',
  ],
  [
    /deposit can only be applied to a charge/i,
    'A deposit can only be applied to a charge, not to a discount or a reversal.',
    'validation',
  ],
  [
    /that charge has been reversed/i,
    'That charge has been reversed, so nothing is owed on it. Choose another charge.',
    'validation',
  ],

  [
    /this reservation was cancelled\. record a refund/i,
    'This reservation was cancelled. Record a refund rather than a new payment.',
    'validation',
  ],

  /*
   * Settling up on a cancelled booking (20261115100200, 20261115100300).
   *
   * Without these the 23514 fallback answers for all of them with "some of the
   * values entered are not valid", which says nothing about money and sends
   * the desk looking at the form rather than at the booking.
   */
  [
    /already been used for a different payment/i,
    'This payment may already have been recorded. Close this and check the list before trying again.',
    'conflict',
  ],
  [
    /cancelled reservation cannot take a deposit/i,
    'A cancelled reservation cannot take a deposit. The vehicle is not going anywhere.',
    'validation',
  ],
  [
    /nothing is owed on this cancelled reservation/i,
    'Nothing is owed on this cancelled booking. Record a refund rather than a payment.',
    'validation',
  ],
  [
    /is owed on this cancelled reservation/i,
    'That is more than this cancelled booking still charges.',
    'validation',
  ],
  [
    /has been received on this contract/i,
    'You cannot refund more than has been received.',
    'validation',
  ],
  [
    /only a cancelled booking can carry a cancellation fee/i,
    'Only a cancelled booking can carry a cancellation fee.',
    'conflict',
  ],
  [
    /a cancellation fee cannot be negative/i,
    'A cancellation fee cannot be negative.',
    'validation',
  ],
  [/that payment has already been voided/i, 'That payment has already been voided.', 'conflict'],
  [
    /an extension must end after/i,
    'An extension has to end after the current return date.',
    'validation',
  ],
  [
    /before the customer collects it/i,
    'The vehicle can only be changed before the customer collects it.',
    'conflict',
  ],
  [
    /retired from the fleet|not in service/i,
    'That vehicle is not available to rent.',
    'validation',
  ],
  [
    /confirm the reservation before issuing a contract/i,
    'Confirm the reservation before issuing a contract.',
    'conflict',
  ],
  [
    /a cancelled reservation has no contract/i,
    'A cancelled reservation has no contract to issue.',
    'conflict',
  ],
  [
    /the discount on this contract exceeds its charges/i,
    'The discount is larger than everything being charged on this contract.',
    'validation',
  ],
  [
    /a signed contract cannot be returned to unsigned/i,
    'A signed contract cannot be marked unsigned.',
    'conflict',
  ],

  // A cost attached to a maintenance record is constrained at the database
  // level. Each refusal below is already a sentence written for the desk and
  // names the step that unblocks it; without these entries the generic 23514
  // fallback would replace all four with "some of the values entered are not
  // valid", which says nothing about the maintenance link.
  [
    /already attached to another maintenance record/i,
    'This cost is already attached to another maintenance record. Unlink it there first, then attach it to the other one.',
    'conflict',
  ],
  [
    /attached to maintenance has to stay a vehicle cost/i,
    'This cost is attached to a maintenance record, so it has to stay a vehicle cost. Unlink it from the maintenance record first, then change how it is allocated.',
    'conflict',
  ],
  [
    /attached to maintenance has to stay on the vehicle that was worked on/i,
    'This cost is attached to a maintenance record, so it has to stay on the vehicle that was worked on. Unlink it from the maintenance record first, then move it.',
    'conflict',
  ],
  [
    /maintenance was cancelled, so no new costs/i,
    'That maintenance was cancelled, so no new costs can be attached to it.',
    'conflict',
  ],

  /*
   * DAMAGE ASSESSMENT (20270206100000). UAT P1.
   *
   * RNT-2026-00065 / INC-2026-00003. The assessment of $350 against a
   * zero-excess package failed, and what the manager was shown was the generic
   * 23514 fallback: "some of the values entered are not valid. Check the
   * highlighted fields." Nothing was highlighted, because nothing entered was
   * wrong. That defect is fixed at its source -- a fully covered assessment is
   * now recorded and raises no charge -- but the refusals that REMAIN correct
   * must each say what they mean, so that a real refusal is never again
   * indistinguishable from a fault.
   *
   * The configuration refusal is raised with 42501 because the schema has one
   * code for "this is not allowed here". It is not a permission problem: the
   * manager has the role, the agency has not set the policy. Left to the
   * pass-through it would read "You do not have permission to do that" and
   * send them to the wrong screen.
   */
  [
    /has not configured a structured damage policy/i,
    'This agency has not set up a damage policy, so damage cannot be assessed here yet. Set it in Settings, Rental policies. Until then, damage is charged by adding a charge to the rental directly.',
    'validation',
  ],
  [
    /this incident has already been assessed/i,
    'This incident has already been assessed. A revised figure is a revision of that assessment, not a second one — open the existing assessment to change it, so the customer cannot be charged twice for one incident.',
    'conflict',
  ],
  [
    /requires evidence before damage is charged/i,
    'This agency requires evidence before damage is charged, and this incident has nothing attached. Add the photographs or the report to the incident first.',
    'validation',
  ],
  [
    /that incident does not belong to this rental/i,
    'That incident belongs to a different rental. Choose one recorded against this hire.',
    'validation',
  ],
  [
    /state the assessed amount/i,
    'Enter what the damage was assessed at. It is the full cost of the damage, before any protection is applied — the cover is worked out from it.',
    'validation',
    'assessedAmount',
  ],
  [
    /record what the assessment found/i,
    'Record what the assessment found. It is what the customer and the insurer are shown, so a figure on its own is not enough.',
    'validation',
    'assessmentNotes',
  ],

  /*
   * ASSIGNING MONEY ON ACCOUNT (20261203100100, 20261115100500). MP-022.
   *
   * Every refusal below is raised with errcode 23514 and is already a sentence
   * written for the desk, several of them carrying the figure that matters.
   * Without these entries the generic 23514 fallback answered ALL of them with
   * "some of the values entered are not valid. Check the highlighted fields."
   * -- which named no field, because in most of these cases no field is at
   * fault, and sent an operator to correct a form that was already correct.
   *
   * That is the half of MP-022 the owner actually saw. The other half, the
   * reason the attempt was refused at all, is the account balance.
   */
  [
    /nothing is held on this customer's account in/i,
    'There is nothing left on this customer’s account in this currency. The money that arrived has already been applied to a booking or paid back out — open the customer’s payments to see where it went.',
    'conflict',
    'amount',
  ],
  [
    /is held on this customer's account/i,
    'That is more than this customer’s account still holds. Lower the amount, or check the customer’s payments to see what has already been applied.',
    'validation',
    'amount',
  ],
  [
    /of that payment is still unallocated/i,
    'That is more of this payment than is still unassigned. Lower the amount.',
    'validation',
    'amount',
  ],
  [
    /is still owing on that invoice/i,
    'That is more than this booking still owes. Lower the amount, or choose another booking.',
    'validation',
    'amount',
  ],
  [
    /an allocation must be for a positive amount/i,
    'Enter an amount above zero. Assigning nothing records nothing.',
    'validation',
    'amount',
  ],
  [
    /that payment came from a different customer/i,
    'That booking belongs to a different customer. Money can only be assigned to the bookings of the customer who paid it.',
    'conflict',
    'invoice',
  ],
  [
    /that booking belongs to somebody else/i,
    'That booking belongs to a different customer. Money can only be assigned to the bookings of the customer who paid it.',
    'conflict',
    'invoice',
  ],
  [
    /that payment is already against a booking/i,
    'This payment is already against a booking, so there is nothing left to decide. Assigning is for money held on the customer’s account.',
    'conflict',
  ],
  [
    /a deposit is not settlement/i,
    'A deposit is the customer’s money being held, not payment for the hire. Apply it on the booking instead.',
    'conflict',
  ],
  [
    /only money received can be allocated/i,
    'That is a refund going out, not money received. Only money received can be assigned to a booking.',
    'conflict',
  ],
  [
    /a voided payment cannot be allocated/i,
    'This payment was voided, so it can no longer be assigned.',
    'conflict',
  ],
  [
    /only an issued invoice can be paid/i,
    'That invoice has not been issued, or has been cancelled. Issue the invoice on the booking first.',
    'conflict',
    'invoice',
  ],
  [
    /a credit note is not paid/i,
    'That document is a credit note. It reduces what is owed rather than being paid.',
    'conflict',
    'invoice',
  ],
  [
    /that payment and that invoice belong to different agencies/i,
    'That payment and that invoice belong to different agencies.',
    'conflict',
  ],
  [
    /money cannot be moved between currencies/i,
    'That booking is in a different currency. Money cannot be moved between currencies here.',
    'conflict',
    'invoice',
  ],
  [
    /a reversal cannot itself be reversed/i,
    'This row is already a reversal, so it cannot be reversed again. Assign the money afresh instead.',
    'conflict',
  ],
  [
    /reversing an allocation requires a reason/i,
    'Say why this assignment is being undone. The reason is kept with the record.',
    'validation',
    'reason',
  ],

  // A return is recorded once. Repeating the check-in with different readings
  // is refused rather than silently overwriting the first return.
  [
    /this rental has already been returned/i,
    'This rental has already been returned. Refresh the page to see the recorded return.',
    'conflict',
  ],

  /*
   * MP-026 DR-D. The amendment surface: early handover, the quotes that make it
   * atomic, extension previews and invoice replacement.
   *
   * R4.1-12. Every sentence below was already being written by the database and
   * thrown away here, because none of them names a constraint or an index and the
   * loop above had nothing to match. What reached the desk instead was whichever
   * SQLSTATE fallback applied — "Some of the values entered are not valid. Check
   * the highlighted fields." for a 23514 — above a dialog with no field
   * highlighted and nothing wrong with anything typed in it. The refusals are
   * correct; only their delivery was broken.
   */
  [
    /early handover access denied/i,
    'You do not have access to amend this handover. Ask an administrator for billing access in this agency.',
    'permission',
  ],
  [
    /this is not a valid early handover amendment/i,
    'This handover cannot be amended. The rental has to still be reserved, and the handover time has to be before the scheduled collection and not in the future.',
    'validation',
    'at',
  ],
  [
    /the vehicle is n(?:ot|o longer) available for the revised handover period/i,
    'The vehicle is not free for the whole revised period. Another rental or a maintenance booking overlaps it. Choose a different handover time.',
    'conflict',
    'at',
  ],
  [
    /the assigned vehicle is no longer available for handover/i,
    'This vehicle is no longer available for handover. Check its status and its maintenance bookings, then request a fresh preview.',
    'conflict',
  ],
  [
    /this issued invoice lacks supported tax attribution for the amended charges/i,
    'The issued invoice for this rental has no supported tax attribution for the amended charges. Complete an authorised invoice correction before changing the financial terms.',
    'conflict',
  ],
  [
    /an early handover requires an explicit schedule and pricing amendment preview/i,
    'An early handover needs an accepted schedule and pricing preview. Request the preview, review the revised amounts, then confirm.',
    'conflict',
  ],
  [
    /choose to keep the agreed hire or enter a valid daily rate to reprice/i,
    'Choose whether to keep the agreed hire price or reprice it, and enter a valid daily rate if you are repricing.',
    'validation',
    'dailyRate',
  ],
  [
    /enter a valid daily hire amount within the supported monetary range/i,
    'That daily hire amount is outside the supported range. Enter a smaller amount.',
    'validation',
    'dailyRate',
  ],
  [
    /handover preview expired or access denied\. refresh the amendment/i,
    'This handover preview has expired or is no longer yours to use. Request a fresh preview and review the amounts again.',
    'conflict',
  ],
  [
    /rental, availability or financial facts changed after preview\. refresh the amendment/i,
    'The rental changed after this preview was prepared. Request a fresh preview and review the revised amounts.',
    'conflict',
  ],
  [
    /confirm a current server extension preview before extending this rental/i,
    'Extending this rental needs an accepted extension preview. Request the preview, review the revised amounts, then confirm.',
    'conflict',
  ],
  [
    /extension quote expired or access denied\. refresh the preview/i,
    'This extension preview has expired or is no longer yours to use. Request a fresh preview and review the amounts again.',
    'conflict',
  ],
  [
    /rental or financial facts changed after preview\. refresh and confirm the extension again/i,
    'The rental changed after this extension preview was prepared. Request a fresh preview and review the revised amounts.',
    'conflict',
  ],
  [
    /the vehicle is n(?:ot|o longer) available for the proposed extension/i,
    'The vehicle is not free for the proposed extension. Another rental or a maintenance booking overlaps it.',
    'conflict',
  ],
  [
    /the extended rental must end after the current return time/i,
    'An extension has to end after the current return time.',
    'validation',
    'endsAt',
  ],
  [
    /rental extension access denied/i,
    'You do not have access to extend this rental. Ask an administrator for billing access in this agency.',
    'permission',
  ],
  [
    /only a manager with billing access can replace an invoice/i,
    'Only a manager with billing access can replace an issued invoice.',
    'permission',
  ],
  [
    /invoice correction access denied/i,
    'You do not have access to correct this invoice. Ask an administrator for billing access in this agency.',
    'permission',
  ],
  [
    /replacing an invoice requires a reason/i,
    'Say why this invoice is being replaced. The reason is kept with the record.',
    'validation',
    'reason',
  ],
  [
    /this rental has no issued invoice to replace/i,
    'There is no issued invoice on this rental to replace.',
    'conflict',
  ],
  [
    /this replacement preview expired\. refresh and review the current amounts/i,
    'This replacement preview has expired. Refresh it and review the current amounts before issuing.',
    'conflict',
  ],
  [
    /rental finances changed after preview\. refresh and review the replacement amounts/i,
    'The rental finances changed after this preview was prepared. Refresh it and review the replacement amounts.',
    'conflict',
  ],
  [
    /refresh and confirm the replacement invoice preview before issuing documents/i,
    'Review and confirm the replacement invoice preview before issuing the documents.',
    'conflict',
  ],
  [
    /this invoice does not carry the current standalone customer credit/i,
    'This invoice does not carry the current standalone customer credit. Refresh it before issuing.',
    'conflict',
  ],
]

/**
 * What kind of failure each Edge Function error CATEGORY is.
 *
 * The functions answer `{ error: { category, message } }` and write their own
 * sentence, so nothing here rewrites the words; this decides how the interface
 * treats them. Anything not listed is `validation`, which is the old default and
 * is never worse than silence.
 *
 * `closing` is the refusal the billing function gives an agency that has asked
 * to close. It is a conflict, not a validation failure: nothing was typed
 * wrongly, the agency is on its way out, and restoring it is what unblocks the
 * purchase. It exists because a closing agency that subscribes makes its own
 * purge impossible for ever — see closureCheckoutRefusal.
 */
const FUNCTION_ERROR_KINDS: Readonly<Record<string, AppErrorKind>> = {
  permission_denied: 'permission',
  closing: 'conflict',
  already_subscribed: 'conflict',
}

export function functionErrorKind(category: string | undefined): AppErrorKind {
  if (category === undefined) return 'validation'
  return FUNCTION_ERROR_KINDS[category] ?? 'validation'
}

/** SQLSTATE fallbacks when no constraint-specific message matched. */
const SQLSTATE_MESSAGES: Readonly<Record<string, readonly [string, AppErrorKind]>> = {
  '23505': ['That record already exists.', 'conflict'],
  '23503': [
    'This record is still referenced elsewhere and cannot be removed. Archive it instead.',
    'conflict',
  ],
  '23514': [
    'Some of the values entered are not valid. Check the highlighted fields.',
    'validation',
  ],
  '23P01': ['This conflicts with an existing record for the same period.', 'conflict'],
  '22004': ['A required value was missing.', 'validation'],
  '22023': ['One of the values entered is not valid.', 'validation'],
  '42501': ['You do not have permission to do that.', 'permission'],
  '42P01': ['The database schema is out of date. Apply the pending migrations.', 'configuration'],
  '42883': ['The database schema is out of date. Apply the pending migrations.', 'configuration'],
  P0002: ['That record could not be found.', 'notFound'],
  PGRST116: ['That record could not be found.', 'notFound'],
  PGRST301: ['Your session has expired. Sign in again.', 'auth'],
}

/**
 * Shapes Postgres itself produces.
 *
 * W2-F04. Everything above this line is a sentence somebody wrote by hand, one
 * refusal at a time, and that list was never going to keep up. A sweep of the
 * migration tree finds 600 distinct `raise exception` sentences; 70 of them, in
 * the deposit, tax, optional-product and lifecycle workflows alone, were being
 * thrown away in favour of a generic fallback. "You do not have permission to
 * do that" is what an agency administrator saw when a tax had been archived.
 *
 * The signal that separates the two is reliable without being a guess.
 * Postgres's own text for these states has a fixed shape: it quotes a relation,
 * a constraint or a column, or it is one of a handful of fixed phrases. A
 * refusal raised by this schema does not. So a message that does NOT match the
 * shape below came from a `raise exception` in our own migrations, is already
 * addressed to a person, and is passed through rather than discarded.
 *
 * The explicit table still wins: it is matched first, and it remains where a
 * refusal goes when the server's own sentence is not the one the desk needs.
 */
const POSTGRES_OWN_TEXT =
  /violates (check|unique|foreign key|not-null|exclusion|row-level) |duplicate key value|row-level security|permission denied for|null value in column|invalid input (syntax|value) for|could not serialize access|deadlock detected|relation "|column "|does not exist|query returned no rows|no_data_found|conflicting key value/i

/**
 * Database internals that must not reach a screen even inside a hand-written
 * sentence. A refusal naming one of these is treated as unfit for the desk and
 * falls back to the generic message rather than being passed through.
 */
const LEAKS_INTERNALS =
  /\b(pg_[a-z_]+|app\.[a-z_]+|public\.[a-z_]+|auth\.[a-z_]+|storage\.[a-z_]+|search_path|sqlstate)\b|::[a-z_]+/i

/**
 * Opaque identifiers and credential-shaped values. These are data rather than
 * schema, so `LEAKS_INTERNALS` cannot see them.
 *
 * No refusal in the migration tree interpolates one today: of the 238 templates
 * that interpolate a value at all, none passes a row identifier, an email
 * address or a phone number, and `refusal-dynamic-values.node.test.ts` asserts
 * that this stays true. But "no template does it yet" is a fact about the schema
 * on one day, not a property of this function — and this function is what would
 * carry such a value to a screen the day a migration added one. A refusal
 * carrying one falls back to the generic sentence.
 */
const LEAKS_IDENTIFIERS =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\b[0-9a-f]{32,}\b|\bey[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.|sb_(secret|publishable)_/i

/**
 * The kind a passed-through refusal carries, by the SQLSTATE this schema raises
 * it with. Codes absent here never pass through: without a kind the screen
 * cannot decide tone or placement, and guessing one is worse than falling back.
 */
const PASS_THROUGH_KINDS: Readonly<Record<string, AppErrorKind>> = {
  '22003': 'validation',
  '22004': 'validation',
  '22023': 'validation',
  '23502': 'validation',
  '23503': 'conflict',
  '23504': 'conflict',
  '23505': 'conflict',
  '23514': 'validation',
  '23P01': 'conflict',
  '40001': 'conflict',
  '42501': 'permission',
  '55000': 'conflict',
  '55006': 'conflict',
  P0001: 'validation',
  P0002: 'notFound',
}

/**
 * The refusal the server wrote, when the server wrote one for a person.
 *
 * Returns null when the text is Postgres's own, when it names database
 * internals, when it carries an opaque identifier, or when it is too long or
 * too short to be a sentence meant for a screen. Those all fall through to the
 * existing behaviour.
 */
function serverWrittenRefusal(message: string): string | null {
  const text = message.trim()
  if (text.length < 12 || text.length > 400) return null
  if (POSTGRES_OWN_TEXT.test(text)) return null
  if (LEAKS_INTERNALS.test(text)) return null
  if (LEAKS_IDENTIFIERS.test(text)) return null
  // A sentence for the desk ends like one. Postgres fragments and identifiers
  // do not, and neither does a bare code.
  if (!/[.!?]$/.test(text)) return null
  return text
}

/**
 * Supabase Auth failures. Matched on the message and, where Auth sends one, the
 * error code — some messages quote the address, so the code is the stable part.
 */
const AUTH_MESSAGES: ReadonlyArray<readonly [RegExp, string]> = [
  [
    /email_address_invalid|email address .* is invalid/i,
    'That email address cannot be used. Check it for typos or use a different address.',
  ],
  [
    /email_address_not_authorized|email address not authorized/i,
    'Email cannot be sent to that address yet. Ask the administrator of this site to set up email delivery.',
  ],
  [/invalid login credentials/i, 'That email and password combination is not recognised.'],
  [/email not confirmed/i, 'Confirm your email address first — check your inbox for the link.'],
  [
    /user already registered|already been registered/i,
    'An account already exists for this email address.',
  ],
  [/password should be at least/i, 'Choose a longer password.'],
  [
    /for security purposes, you can only request this after/i,
    'Please wait a moment before trying again.',
  ],
  [
    /email rate limit exceeded|over_email_send_rate_limit/i,
    'Too many emails requested. Try again in a few minutes.',
  ],
  [/token has expired or is invalid|invalid_token/i, 'That link has expired. Request a new one.'],
  [/same as the old password/i, 'Choose a password you have not used before.'],
  [
    /signups not allowed|signup_disabled/i,
    'New registrations are currently disabled for this deployment.',
  ],
]

/** `${n} vehicle` or `${n} vehicles`, so no sentence here reads "1 vehicles". */
function vehicles(count: number): string {
  return `${count} ${count === 1 ? 'vehicle' : 'vehicles'}`
}

interface FleetLimitRefusal {
  readonly message: string
  /**
   * The two numbers the server compared. Attached so a caller that knows the
   * agency's tier can word the sentence better than this layer can.
   */
  readonly detail?: Readonly<{ limit: number; count: number }>
}

/**
 * The fleet limit, raised with errcode 55000 from two places: the per-row trigger
 * ("Your plan covers % vehicles. You have %.") and the batch import ("This import
 * has % vehicles but your plan has room for % more (limit %, in use %).").
 * Both put database sentences in front of a person, so both are rewritten here.
 * The numbers are read out of the sentence; the wording is ours.
 *
 * THIS LAYER HAS NO AGENCY AND NO READER. It cannot know the tier, so it must not
 * name one, must not assert a bespoke limit the agency may not have, and must not
 * send anyone to a support mailbox over something Billing fixes in a click. The
 * sentence it produces is deliberately tier-neutral; `useCreateVehicle` and
 * `useRestoreVehicle` re-word it from `detail` plus the tier they have cached.
 */
function fleetLimitRefusal(raw: string): FleetLimitRefusal | null {
  const batch =
    /This import has (\d+) vehicles? but your plan has room for (\d+) more \(limit (\d+)/i.exec(raw)
  if (batch) {
    const [rows, free, limit] = batch.slice(1).map(Number) as [number, number, number]
    const fits = free === 0 ? 'no room for more' : `room for ${free} more`
    return {
      message: `This import has ${vehicles(rows)}, but your agency's limit is ${limit} and there is ${fits}. Nothing was imported. Import fewer vehicles, or retire ones you no longer rent.`,
    }
  }

  const single = /Your plan covers (\d+) vehicles\. You have (\d+)\./i.exec(raw)
  if (single) {
    const [limit, count] = single.slice(1).map(Number) as [number, number]
    return {
      message: `Your plan covers ${vehicles(limit)} and you have ${count}. Retire one you no longer rent, or see Billing to move up.`,
      detail: { limit, count },
    }
  }

  return null
}

interface DriverCommitmentRefusal {
  readonly message: string
  /**
   * The commitment the server named, so a caller can reach the conflicting
   * rental instead of asking the desk to go and search for the reference.
   */
  readonly detail: Readonly<{
    driver: string
    reference: string
    vehicle: string
    from?: string
    to?: string
  }>
}

/** One fact out of a database sentence, bounded so a long value cannot flood a dialog. */
function clipFact(value: string | undefined, max = 120): string {
  const text = (value ?? '').trim()
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/**
 * The driver availability refusal, raised with errcode 23P01 by
 * `app.validate_rental_driver_commitments`.
 *
 * DR-D R4.2. This is the refusal whose usefulness IS its detail. "This conflicts
 * with an existing record for the same period" — the 23P01 fallback — tells the
 * desk nothing it can act on, while the driver, the rental reference, the vehicle
 * and the overlapping dates say exactly which booking to move. The amending
 * staff member saw an early handover fail with no reason at all because this
 * sentence was being thrown away on the way to the screen.
 *
 * Those facts are already tenant-scoped by the function that raises them: it
 * filters `rental_drivers` on the amending rental's own organization, so quoting
 * them back widens no boundary.
 *
 * The sentence is still ours, rebuilt from captured groups rather than echoed, so
 * no unrecognised database text can reach a screen through this path.
 */
function driverCommitmentRefusal(raw: string): DriverCommitmentRefusal | null {
  const overlap =
    /Driver availability conflict: (.+?) is already assigned on rental (\S+?) from (.+?) to (.+?)\. Vehicle: (.+?)\. Select another driver/i.exec(
      raw,
    )
  if (overlap) {
    const driver = clipFact(overlap[1])
    const reference = clipFact(overlap[2], 40)
    const from = clipFact(overlap[3], 40)
    const to = clipFact(overlap[4], 40)
    const vehicle = clipFact(overlap[5])
    return {
      message: `${driver} is already driving rental ${reference} (${vehicle}) from ${from} to ${to}, which overlaps this period. Assign a different driver, or choose a handover time that does not overlap.`,
      detail: { driver, reference, vehicle, from, to },
    }
  }

  const custody =
    /(.+?) is still assigned to checked-out vehicle under rental (\S+?) \((.+?)\)\. Return the previous vehicle/i.exec(
      raw,
    )
  if (custody) {
    const driver = clipFact(custody[1])
    const reference = clipFact(custody[2], 40)
    const vehicle = clipFact(custody[3])
    return {
      message: `${driver} still has rental ${reference} (${vehicle}) out with them. Record that return, or assign a different eligible driver, before this handover.`,
      detail: { driver, reference, vehicle },
    }
  }

  return null
}

/**
 * The plate behind a unique-index collision. Postgres puts the offending key in
 * the error details: Key (organization_id, upper(btrim(...)))=(<org id>, PLATE)
 * already exists. Null when the details do not carry it.
 */
function collidingPlate(details: string | null | undefined): string | null {
  const match = /=\([0-9a-f-]{36}, (.+)\) already exists/i.exec(details ?? '')
  return match?.[1]?.trim() || null
}

export function toAppError(error: unknown): AppError {
  // Already mapped — re-mapping would discard the specific message.
  if (error instanceof AppError) return error

  if (error instanceof Error && error.name === 'SupabaseNotConfiguredError') {
    return new AppError('configuration', 'The application is not connected to a database yet.', {
      cause: error,
    })
  }

  if (!isPostgresLikeError(error)) {
    return new AppError('unknown', 'Something went wrong. Please try again.', { cause: error })
  }

  const raw = [error.message, error.details ?? '', error.hint ?? ''].join(' ')
  const code = typeof error.code === 'string' ? error.code : undefined

  if (/failed to fetch|networkerror|network request failed|load failed/i.test(error.message)) {
    return new AppError(
      'network',
      'Could not reach the server. Check your connection and try again.',
      { code, cause: error },
    )
  }

  const limit = fleetLimitRefusal(raw)
  if (limit) {
    return new AppError('validation', limit.message, { code, detail: limit.detail, cause: error })
  }

  const driverConflict = driverCommitmentRefusal(raw)
  if (driverConflict) {
    return new AppError('conflict', driverConflict.message, {
      code,
      detail: driverConflict.detail,
      cause: error,
    })
  }

  if (/vehicles_plate_unique_idx/i.test(raw)) {
    const plate = collidingPlate(error.details)
    if (plate) {
      return new AppError(
        'conflict',
        `A vehicle with the registration plate ${plate} is already in your fleet.`,
        { code, field: 'registrationPlate', cause: error },
      )
    }
  }

  for (const entry of CONSTRAINT_MESSAGES) {
    const [pattern, message, kind] = entry
    if (pattern.test(raw)) {
      return new AppError(kind, message, { code, field: entry[3], cause: error })
    }
  }

  const authText = code ? `${error.message} ${code}` : error.message
  for (const [pattern, message] of AUTH_MESSAGES) {
    if (pattern.test(authText)) return new AppError('auth', message, { code, cause: error })
  }

  if (/row-level security/i.test(raw)) {
    return new AppError('permission', 'You do not have permission to do that in this agency.', {
      code,
      cause: error,
    })
  }

  // W2-F04. A refusal this schema wrote for the desk outranks the generic
  // sentence for its SQLSTATE. Only `error.message` is considered: `details`
  // and `hint` are Postgres's own and are not written for a screen.
  if (code && code in PASS_THROUGH_KINDS) {
    const written = serverWrittenRefusal(error.message)
    if (written) {
      return new AppError(PASS_THROUGH_KINDS[code]!, written, { code, cause: error })
    }
  }

  if (code) {
    const mapped = SQLSTATE_MESSAGES[code]
    if (mapped) return new AppError(mapped[1], mapped[0], { code, cause: error })
  }

  return new AppError('unknown', 'Something went wrong. Please try again.', { code, cause: error })
}

/** Convenience for toasts and inline alerts. */
export function toErrorMessage(error: unknown): string {
  return toAppError(error).message
}

/**
 * A refusal, split into the field it belongs on and what to say there.
 *
 * UAT-002's remedy, in the form a form can use. `field` is undefined when the
 * refusal is about the record rather than about one box — a lapsed
 * subscription, a permission, a vehicle somebody else deleted — and those stay
 * page-level messages, because putting them on a field would be a lie about
 * where the problem is.
 */
export function toFieldError(error: unknown): {
  field: string | undefined
  message: string
} {
  const app = toAppError(error)
  return { field: app.field, message: app.message }
}
