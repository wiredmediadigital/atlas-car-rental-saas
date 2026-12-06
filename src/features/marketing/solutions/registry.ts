export type SolutionCapabilityStatus =
  'VERIFIED' | 'PARTIALLY_SUPPORTED' | 'UNVERIFIED' | 'NOT_SUPPORTED'

export interface SolutionFaq {
  question: string
  answer: string
}

export interface SolutionMarketingConfig {
  solutionId: string
  slug: string
  solutionName: string
  proposedPath: string
  vehicleCategories: readonly string[]
  businessCategories: readonly string[]
  hero: {
    eyebrow: string
    headline: string
    description: string
  }
  challenges: readonly string[]
  capabilities: readonly string[]
  workflows: readonly string[]
  faqs: readonly SolutionFaq[]
  seo: {
    title: string
    description: string
    primaryKeyword: string
    secondaryKeywords: readonly string[]
  }
  relatedSolutions: readonly string[]
  relatedCountries: readonly string[]
  publicationStatus: 'DRAFT'
  indexingEligible: false
  capabilityVerificationStatus: SolutionCapabilityStatus
  approvalEvidence: readonly string[]
}

export interface LeasingOpportunity {
  slug: string
  name: string
  status: 'FUTURE_OPPORTUNITY'
  reason: string
  unsupportedCapabilities: readonly string[]
}

const BASE_APPROVAL = [] as const

function solution(
  input: Omit<
    SolutionMarketingConfig,
    'publicationStatus' | 'indexingEligible' | 'approvalEvidence'
  >,
): SolutionMarketingConfig {
  return {
    ...input,
    publicationStatus: 'DRAFT',
    indexingEligible: false,
    approvalEvidence: BASE_APPROVAL,
  }
}

export const solutionRegistry: readonly SolutionMarketingConfig[] = [
  solution({
    solutionId: 'vehicle-rental',
    slug: 'vehicle-rental-software',
    solutionName: 'Vehicle rental software',
    proposedPath: '/vehicle-rental-software',
    vehicleCategories: ['Passenger cars', 'SUVs', 'Vans', 'Commercial vehicles', 'Mixed fleets'],
    businessCategories: [
      'Independent rental agencies',
      'Corporate rental providers',
      'Mixed-fleet operators',
    ],
    hero: {
      eyebrow: 'Vehicle rental & fleet management software',
      headline: 'Run your entire vehicle rental business from one place.',
      description:
        'Pevvy connects reservations, vehicles, contracts, customers, payments, expenses and daily rental operations in one workspace.',
    },
    challenges: [
      'A growing fleet needs one availability view instead of disconnected calendars.',
      'Rental contracts, deposits and customer records should stay attached to each booking.',
      'Owners need operating reports that include both revenue and fleet costs.',
    ],
    capabilities: [
      'Track rental vehicles, status, documents and availability.',
      'Manage reservations, contracts, customers, drivers, payments and deposits.',
      'Review expenses, financing records and operating reports by vehicle.',
    ],
    workflows: [
      'Move a rental from reservation through pickup, active hire, return and completion.',
      'Keep the booking calendar aligned with vehicle availability.',
      'Give team members role-based access to the work their job requires.',
    ],
    faqs: [
      {
        question: 'What types of vehicles can Pevvy organize?',
        answer:
          'Pevvy records rental vehicles and their categories, so operators can organize passenger, utility, commercial and mixed fleets. Specialized workflows should be confirmed during onboarding.',
      },
      {
        question: 'Does this page change my subscription price?',
        answer:
          'No. Pevvy pricing remains based on fleet size and uses the existing pricing component and billing configuration.',
      },
      {
        question: 'Can my team manage contracts and deposits?',
        answer:
          'The existing rental workflow keeps contracts, rental charges and refundable deposits separate, with access controlled by agency permissions.',
      },
      {
        question: 'Is this a leasing management system?',
        answer:
          'No. Pevvy includes internal vehicle financing records, but comprehensive customer-facing leasing administration remains a future opportunity.',
      },
    ],
    seo: {
      title: 'Vehicle rental software | Pevvy',
      description:
        'Vehicle rental software for reservations, fleets, contracts, customers, payments, expenses and reporting in one connected Pevvy workspace.',
      primaryKeyword: 'Vehicle rental software',
      secondaryKeywords: [
        'vehicle rental management software',
        'rental fleet software',
        'vehicle rental business software',
      ],
    },
    relatedSolutions: [
      'fleet-rental-management-software',
      'commercial-vehicle-rental-software',
      'long-term-vehicle-rental-software',
    ],
    relatedCountries: ['united-states', 'canada', 'united-kingdom'],
    capabilityVerificationStatus: 'VERIFIED',
  }),
  solution({
    solutionId: 'car-rental',
    slug: 'car-rental-software',
    solutionName: 'Car rental software',
    proposedPath: '/car-rental-software',
    vehicleCategories: ['Passenger cars', 'SUVs', 'Luxury vehicles', 'Sports cars'],
    businessCategories: [
      'Independent car rental agencies',
      'Airport rental operators',
      'Tourist-oriented rental businesses',
    ],
    hero: {
      eyebrow: 'Car rental operations',
      headline: 'Give every rental car a clearer operating record.',
      description:
        'Pevvy brings car reservations, contracts, customers, payments, deposits, fleet status and reporting together for rental agencies.',
    },
    challenges: [
      'Double-booked vehicles create avoidable desk work.',
      'Customer and driver details are difficult to keep beside the contract.',
      'Revenue and running costs are often reviewed in separate tools.',
    ],
    capabilities: [
      'Manage car availability and booking calendars.',
      'Keep rental lifecycle, driver records, charges and deposits together.',
      'Review expenses, financing and reports by vehicle.',
    ],
    workflows: [
      'Confirm a reservation against the fleet calendar.',
      'Create a contract with customer, driver, vehicle and payment context.',
      'Complete return and close the rental while preserving the record.',
    ],
    faqs: [
      {
        question: 'Can independent agencies use Pevvy?',
        answer:
          'Yes. The product is designed around an agency workspace with fleet, rental, customer, team and reporting modules.',
      },
      {
        question: 'Does Pevvy support airport rentals?',
        answer:
          'Airport operators can use the same reservation, fleet and contract workflows. Airport-specific permits, integrations or local claims require separate verification.',
      },
      {
        question: 'Can I record a security deposit?',
        answer:
          'Yes. The rental workflow separates a refundable deposit from rental revenue and tracks when it is held or returned.',
      },
      {
        question: 'Are car-specific prices different?',
        answer: 'No. Pevvy does not introduce industry-specific or country-specific pricing.',
      },
    ],
    seo: {
      title: 'Car rental software | Pevvy',
      description:
        'Car rental software for reservations, rental contracts, vehicles, customers, deposits, payments and reports.',
      primaryKeyword: 'Car rental software',
      secondaryKeywords: [
        'car rental management software',
        'car hire software',
        'rental agency software',
      ],
    },
    relatedSolutions: [
      'vehicle-rental-software',
      'airport-car-rental-software',
      'luxury-car-rental-software',
    ],
    relatedCountries: ['united-states', 'united-arab-emirates', 'ireland'],
    capabilityVerificationStatus: 'VERIFIED',
  }),
  solution({
    solutionId: 'truck-rental',
    slug: 'truck-rental-software',
    solutionName: 'Truck rental software',
    proposedPath: '/truck-rental-software',
    vehicleCategories: ['Commercial trucks', 'Pickup trucks', 'Utility vehicles', 'Mixed fleets'],
    businessCategories: [
      'Truck rental companies',
      'Commercial vehicle rental companies',
      'Corporate rental providers',
    ],
    hero: {
      eyebrow: 'Truck rental operations',
      headline: 'Truck rental software for commercial vehicle fleets.',
      description:
        'Pevvy gives truck rental teams one view of vehicle availability, contracts, drivers, deposits, expenses and operating performance.',
    },
    challenges: [
      'Commercial vehicles carry more operational detail than a simple booking list.',
      'Availability must account for active rentals, returns and maintenance information.',
      'Truck expenses and financing obligations need to remain visible beside utilization.',
    ],
    capabilities: [
      'Organize commercial vehicle records, categories and status.',
      'Manage truck reservations, rental duration, contracts, customers and drivers.',
      'Record deposits, expenses, financing information and fleet reports.',
    ],
    workflows: [
      'Match a truck request to an available vehicle and rental dates.',
      'Keep the driver and contract context with the rental.',
      'Review utilization, costs and operating result without claiming specialized telematics.',
    ],
    faqs: [
      {
        question: 'Can Pevvy manage commercial trucks?',
        answer:
          'Pevvy supports vehicle records, categories, rental lifecycle, customers, contracts, payments, expenses and reporting. Specialized compliance or telematics workflows are not implied.',
      },
      {
        question: 'Does truck rental require a separate plan?',
        answer: 'No. The existing plans are priced by fleet size, not by vehicle category.',
      },
      {
        question: 'Can I manage pickup trucks and vans too?',
        answer:
          'They can be represented as vehicle categories within the same fleet workspace, subject to the capabilities confirmed for your operation.',
      },
      {
        question: 'Does Pevvy calculate mileage billing?',
        answer: 'Mileage billing is not presented as a verified automated capability on this page.',
      },
    ],
    seo: {
      title: 'Truck rental software | Pevvy',
      description:
        'Truck rental software for commercial vehicle availability, reservations, contracts, deposits, expenses and fleet reporting.',
      primaryKeyword: 'Truck rental software',
      secondaryKeywords: [
        'commercial truck rental software',
        'truck fleet rental software',
        'utility vehicle rental software',
      ],
    },
    relatedSolutions: [
      'commercial-vehicle-rental-software',
      'pickup-truck-rental-software',
      'fleet-rental-management-software',
    ],
    relatedCountries: ['united-states', 'canada', 'saudi-arabia'],
    capabilityVerificationStatus: 'PARTIALLY_SUPPORTED',
  }),
  solution({
    solutionId: 'van-rental',
    slug: 'van-rental-software',
    solutionName: 'Van rental software',
    proposedPath: '/van-rental-software',
    vehicleCategories: ['Cargo vans', 'Passenger vans', 'Minivans', 'Mixed fleets'],
    businessCategories: [
      'Van rental companies',
      'Tourist-oriented rental businesses',
      'Corporate rental providers',
    ],
    hero: {
      eyebrow: 'Van rental operations',
      headline: 'Coordinate cargo and passenger van rentals with less chasing.',
      description:
        'Pevvy connects van availability, reservations, contracts, customers, payments, deposits and fleet expenses in one operating view.',
    },
    challenges: [
      'Cargo and passenger vans often serve different booking patterns.',
      'Longer rentals make availability and return planning important.',
      'Teams need customer, driver and vehicle context without duplicate entry.',
    ],
    capabilities: [
      'Track cargo and passenger vehicles with status and documents.',
      'Schedule daily and longer-duration rentals against the fleet.',
      'Connect payments, deposits, expenses and reporting to each rental record.',
    ],
    workflows: [
      'Plan a van reservation against the shared calendar.',
      'Capture contract and driver details at handover.',
      'Review return, deposit and fleet cost information after completion.',
    ],
    faqs: [
      {
        question: 'Is Pevvy suitable for cargo van rentals?',
        answer:
          'Pevvy can organize vehicle records, reservations, contracts, customers, payments and expenses for cargo van operations. Cargo-specific compliance claims are not included.',
      },
      {
        question: 'Can passenger and cargo vans share one fleet?',
        answer: 'Yes. Different vehicle categories can be organized within one fleet workspace.',
      },
      {
        question: 'Can van businesses offer longer rentals?',
        answer:
          'The rental lifecycle supports rental dates and operational records; a comprehensive leasing administration product is not implied.',
      },
      {
        question: 'Are van plans priced differently?',
        answer: 'No. The existing pricing structure is based on fleet size.',
      },
    ],
    seo: {
      title: 'Van rental software | Pevvy',
      description:
        'Van rental software for cargo and passenger fleets, reservations, contracts, drivers, payments, deposits and reporting.',
      primaryKeyword: 'Van rental software',
      secondaryKeywords: [
        'cargo van rental software',
        'passenger van rental software',
        'van hire management software',
      ],
    },
    relatedSolutions: [
      'vehicle-rental-software',
      'commercial-vehicle-rental-software',
      'long-term-vehicle-rental-software',
    ],
    relatedCountries: ['united-kingdom', 'australia', 'new-zealand'],
    capabilityVerificationStatus: 'VERIFIED',
  }),
  solution({
    solutionId: 'luxury-car-rental',
    slug: 'luxury-car-rental-software',
    solutionName: 'Luxury car rental software',
    proposedPath: '/luxury-car-rental-software',
    vehicleCategories: ['Luxury vehicles', 'Premium SUVs', 'Sports cars'],
    businessCategories: [
      'Luxury rental companies',
      'Tourist-oriented rental businesses',
      'Independent rental agencies',
    ],
    hero: {
      eyebrow: 'Premium rental operations',
      headline: 'Keep premium vehicle rentals precise at every handover.',
      description:
        'Pevvy gives luxury rental teams a connected record for availability, contracts, drivers, deposits, payments, expenses and fleet performance.',
    },
    challenges: [
      'Premium vehicles need clear availability and handover records.',
      'Driver and contract context must be easy for the team to review.',
      'Higher-value fleet costs deserve an operating view beyond booking volume.',
    ],
    capabilities: [
      'Organize premium vehicles and availability.',
      'Manage contracts, customers, drivers, payments and refundable deposits.',
      'Review premium fleet expenses, financing records and reports.',
    ],
    workflows: [
      'Reserve a premium vehicle against confirmed dates.',
      'Review customer, driver and contract details at handover.',
      'Connect return, deposit and vehicle cost records.',
    ],
    faqs: [
      {
        question: 'Does Pevvy verify luxury rental insurance?',
        answer:
          'No specialized insurance verification capability is claimed here. The page focuses on verified rental operations and record keeping.',
      },
      {
        question: 'Can I manage premium SUVs and sports cars?',
        answer:
          'They can be represented as vehicle categories in a rental fleet, subject to your operating requirements.',
      },
      {
        question: 'Does Pevvy calculate risk scores?',
        answer: 'No automated risk scoring is advertised.',
      },
      {
        question: 'Can a premium operator use the same pricing?',
        answer: 'Yes. Pevvy pricing remains based on fleet size rather than vehicle class.',
      },
    ],
    seo: {
      title: 'Luxury car rental software | Pevvy',
      description:
        'Luxury car rental software for premium vehicle availability, contracts, drivers, deposits, payments and fleet reporting.',
      primaryKeyword: 'Luxury car rental software',
      secondaryKeywords: [
        'premium vehicle rental software',
        'exotic rental operations',
        'sports car rental software',
      ],
    },
    relatedSolutions: [
      'exotic-car-rental-software',
      'car-rental-software',
      'fleet-rental-management-software',
    ],
    relatedCountries: ['united-arab-emirates', 'united-states', 'united-kingdom'],
    capabilityVerificationStatus: 'PARTIALLY_SUPPORTED',
  }),
  solution({
    solutionId: 'exotic-car-rental',
    slug: 'exotic-car-rental-software',
    solutionName: 'Exotic car rental software',
    proposedPath: '/exotic-car-rental-software',
    vehicleCategories: ['Exotic vehicles', 'Sports cars', 'Luxury vehicles'],
    businessCategories: [
      'Exotic rental companies',
      'Luxury rental companies',
      'Independent rental agencies',
    ],
    hero: {
      eyebrow: 'Exotic rental operations',
      headline: 'Give every high-value rental a connected operating record.',
      description:
        'Pevvy helps exotic rental teams coordinate reservations, contracts, driver records, deposits, payments, expenses and availability.',
    },
    challenges: [
      'Small premium fleets need accurate availability at a glance.',
      'Handover records should stay connected to the customer and driver.',
      'Vehicle expenses and financing records need context beside performance.',
    ],
    capabilities: [
      'Manage exotic vehicle records, categories and status.',
      'Keep reservations, contracts, customers, drivers and deposits connected.',
      'Review payments, expenses, financing records and reports.',
    ],
    workflows: [
      'Plan a reservation around availability and return dates.',
      'Review contract and driver context before handover.',
      'Reconcile payment, deposit and vehicle operating records after return.',
    ],
    faqs: [
      {
        question: 'Does Pevvy provide exotic vehicle insurance workflows?',
        answer:
          'No. Insurance verification and risk assessment are not presented as verified Pevvy capabilities.',
      },
      {
        question: 'Can an exotic rental business track expenses?',
        answer:
          'The existing Expenses and Reports modules support recording and reviewing fleet operating costs.',
      },
      {
        question: 'Can I manage driver records?',
        answer:
          'Customer and driver records are part of the rental workflow; specialized driver-screening claims require separate verification.',
      },
      {
        question: 'Are exotic vehicles priced separately?',
        answer: 'No. The existing plans use fleet size rather than vehicle class.',
      },
    ],
    seo: {
      title: 'Exotic car rental software | Pevvy',
      description:
        'Exotic car rental software for reservations, contracts, driver records, deposits, payments, expenses and fleet reporting.',
      primaryKeyword: 'Exotic car rental software',
      secondaryKeywords: [
        'exotic vehicle rental software',
        'sports car rental management',
        'premium fleet software',
      ],
    },
    relatedSolutions: [
      'luxury-car-rental-software',
      'car-rental-software',
      'vehicle-rental-software',
    ],
    relatedCountries: ['united-arab-emirates', 'united-states', 'south-africa'],
    capabilityVerificationStatus: 'PARTIALLY_SUPPORTED',
  }),
  solution({
    solutionId: 'commercial-vehicle-rental',
    slug: 'commercial-vehicle-rental-software',
    solutionName: 'Commercial vehicle rental software',
    proposedPath: '/commercial-vehicle-rental-software',
    vehicleCategories: ['Commercial trucks', 'Cargo vans', 'Pickup trucks', 'Utility vehicles'],
    businessCategories: [
      'Commercial vehicle rental companies',
      'Corporate rental providers',
      'Mixed-fleet operators',
    ],
    hero: {
      eyebrow: 'Commercial fleet rental',
      headline: 'Coordinate commercial vehicle rentals without losing the operating detail.',
      description:
        'Pevvy brings commercial vehicle records, reservations, contracts, customers, deposits, expenses and reporting into one workspace.',
    },
    challenges: [
      'Commercial fleets combine different vehicle sizes and booking needs.',
      'Operational teams need dates, drivers and vehicle status together.',
      'Fleet costs must be reviewed alongside rental activity.',
    ],
    capabilities: [
      'Track commercial vehicles, categories, documents and availability.',
      'Manage reservations, rental contracts, customers, drivers, payments and deposits.',
      'Review expenses, financing records and fleet reports.',
    ],
    workflows: [
      'Match commercial vehicle demand to available units.',
      'Move a rental through handover and return with contract context.',
      'Review costs and utilization by vehicle or period.',
    ],
    faqs: [
      {
        question: 'Does Pevvy provide commercial compliance management?',
        answer:
          'No. This page describes rental operations and fleet records, not regulatory compliance or permit management.',
      },
      {
        question: 'Can a mixed commercial fleet use Pevvy?',
        answer: 'Yes. Multiple vehicle categories can be organized in one rental fleet.',
      },
      {
        question: 'Can I record financing agreements?',
        answer:
          'Pevvy includes internal vehicle financing records and reports. This is not the same as customer-facing leasing administration.',
      },
      {
        question: 'Can commercial vehicles use the existing plans?',
        answer: 'Yes. Pricing remains tied to fleet size.',
      },
    ],
    seo: {
      title: 'Commercial vehicle rental software | Pevvy',
      description:
        'Commercial vehicle rental software for mixed fleets, reservations, contracts, drivers, deposits, expenses and reporting.',
      primaryKeyword: 'Commercial vehicle rental software',
      secondaryKeywords: [
        'commercial fleet rental software',
        'utility vehicle rental software',
        'business vehicle rental platform',
      ],
    },
    relatedSolutions: [
      'truck-rental-software',
      'van-rental-software',
      'fleet-rental-management-software',
    ],
    relatedCountries: ['united-states', 'canada', 'south-africa'],
    capabilityVerificationStatus: 'PARTIALLY_SUPPORTED',
  }),
  solution({
    solutionId: 'corporate-vehicle-rental',
    slug: 'corporate-vehicle-rental-software',
    solutionName: 'Corporate vehicle rental software',
    proposedPath: '/corporate-vehicle-rental-software',
    vehicleCategories: ['Passenger cars', 'SUVs', 'Vans', 'Commercial vehicles'],
    businessCategories: [
      'Corporate rental providers',
      'Independent rental agencies',
      'Multi-location rental businesses',
    ],
    hero: {
      eyebrow: 'Corporate rental operations',
      headline: 'Give business rentals one shared operational source of truth.',
      description:
        'Pevvy helps corporate rental teams coordinate vehicles, contracts, customers, payments, deposits, expenses and staff workflows.',
    },
    challenges: [
      'Corporate customers and drivers need consistent records.',
      'Multiple staff members need role-appropriate access to rental work.',
      'Managers need operating reports without assembling spreadsheets.',
    ],
    capabilities: [
      'Manage vehicle availability and business rental calendars.',
      'Keep customer, driver, contract, payment and deposit context together.',
      'Use team roles, expenses, financing records and reports.',
    ],
    workflows: [
      'Schedule a vehicle for a corporate rental period.',
      'Assign contract and driver details at handover.',
      'Review rental activity and fleet cost by period.',
    ],
    faqs: [
      {
        question: 'Can corporate rental providers use team roles?',
        answer:
          'Yes. Team management and permissions are part of the existing application, while the database remains the security boundary.',
      },
      {
        question: 'Does this create a corporate billing system?',
        answer:
          'No separate corporate billing product is claimed. The page describes the existing rental and payment records.',
      },
      {
        question: 'Can I operate more than one location?',
        answer:
          'Multi-location suitability should be confirmed against the agency workflow; no unsupported location synchronization claim is made.',
      },
      {
        question: 'What does pricing depend on?',
        answer: 'Pevvy uses its existing fleet-size pricing structure.',
      },
    ],
    seo: {
      title: 'Corporate vehicle rental software | Pevvy',
      description:
        'Corporate vehicle rental software for shared fleet availability, contracts, drivers, payments, deposits, team access and reporting.',
      primaryKeyword: 'Corporate vehicle rental software',
      secondaryKeywords: [
        'business vehicle rental software',
        'corporate car hire software',
        'fleet rental operations',
      ],
    },
    relatedSolutions: [
      'vehicle-rental-software',
      'fleet-rental-management-software',
      'long-term-vehicle-rental-software',
    ],
    relatedCountries: ['united-states', 'united-kingdom', 'australia'],
    capabilityVerificationStatus: 'PARTIALLY_SUPPORTED',
  }),
  solution({
    solutionId: 'airport-car-rental',
    slug: 'airport-car-rental-software',
    solutionName: 'Airport car rental software',
    proposedPath: '/airport-car-rental-software',
    vehicleCategories: ['Passenger cars', 'SUVs', 'Vans', 'Mixed fleets'],
    businessCategories: [
      'Airport rental operators',
      'Independent car rental agencies',
      'Tourist-oriented rental businesses',
    ],
    hero: {
      eyebrow: 'Airport rental operations',
      headline: 'Keep airport rental handovers aligned with the fleet.',
      description:
        'Pevvy connects reservations, vehicle availability, customer and driver records, contracts, payments, deposits and reporting for airport-oriented operators.',
    },
    challenges: [
      'Peak arrival windows make availability and handover coordination important.',
      'Customer and vehicle details need to travel with the booking.',
      'Managers need to see utilization and costs after the rush.',
    ],
    capabilities: [
      'Coordinate booking dates with vehicle availability.',
      'Manage contracts, customers, drivers, payments and deposits.',
      'Review fleet expenses and operating reports.',
    ],
    workflows: [
      'Confirm a reservation for the requested dates.',
      'Prepare the vehicle and contract for handover.',
      'Record return, deposit status and operating costs.',
    ],
    faqs: [
      {
        question: 'Does Pevvy connect to airport systems?',
        answer:
          'No airport-system integration is claimed without separate verification. Pevvy provides the rental operating records described on this page.',
      },
      {
        question: 'Can tourist-oriented agencies use it?',
        answer:
          'Yes. The same reservation, fleet, contract and customer workflows can support tourist-oriented operations.',
      },
      {
        question: 'Does the page claim an airport office?',
        answer:
          'No. Target markets and airport-oriented use cases do not represent Pevvy offices or local service territories.',
      },
      {
        question: 'Can I keep deposits separate from revenue?',
        answer: 'Yes. The application distinguishes refundable deposits from rental charges.',
      },
    ],
    seo: {
      title: 'Airport car rental software | Pevvy',
      description:
        'Airport car rental software for reservations, vehicle availability, contracts, customers, deposits, payments and fleet reports.',
      primaryKeyword: 'Airport car rental software',
      secondaryKeywords: [
        'airport rental management software',
        'airport car hire software',
        'rental fleet scheduling',
      ],
    },
    relatedSolutions: [
      'car-rental-software',
      'vehicle-rental-software',
      'fleet-rental-management-software',
    ],
    relatedCountries: ['united-states', 'united-kingdom', 'jamaica'],
    capabilityVerificationStatus: 'PARTIALLY_SUPPORTED',
  }),
  solution({
    solutionId: 'fleet-rental-management',
    slug: 'fleet-rental-management-software',
    solutionName: 'Fleet rental management software',
    proposedPath: '/fleet-rental-management-software',
    vehicleCategories: ['Passenger cars', 'Trucks', 'Vans', 'Luxury vehicles', 'Mixed fleets'],
    businessCategories: [
      'Growing vehicle fleets',
      'Mixed-fleet operators',
      'Multi-location rental businesses',
    ],
    hero: {
      eyebrow: 'Fleet rental management',
      headline: 'See what your rental fleet is doing before the next booking.',
      description:
        'Pevvy connects fleet status, booking calendars, rental contracts, expenses, financing, team work and reports.',
    },
    challenges: [
      'A larger fleet creates more status and scheduling decisions.',
      'Fleet costs are easy to lose when each vehicle has a separate record.',
      'Operations and finance need the same current information.',
    ],
    capabilities: [
      'Review vehicle status, documents, availability and bookings.',
      'Connect rentals, customers, contracts, payments and deposits.',
      'Report on expenses, financing and operating result by vehicle.',
    ],
    workflows: [
      'Check fleet availability before confirming a rental.',
      'Use calendar and rental status to coordinate handovers.',
      'Review utilization and vehicle economics in reports.',
    ],
    faqs: [
      {
        question: 'Does fleet management include GPS?',
        answer:
          'GPS tracking is available when a compatible provider is connected; Pevvy does not claim built-in tracking hardware.',
      },
      {
        question: 'Can I manage a mixed fleet?',
        answer:
          'Yes. The marketing architecture covers mixed vehicle categories while avoiding unsupported specialized workflows.',
      },
      {
        question: 'Does Pevvy replace accounting software?',
        answer:
          'No. Pevvy provides rental, expense, financing and operating reports, not a full accounting system.',
      },
      {
        question: 'How is pricing calculated?',
        answer: 'The existing subscription structure is priced by fleet size.',
      },
    ],
    seo: {
      title: 'Fleet rental management software | Pevvy',
      description:
        'Fleet rental management software for vehicle status, scheduling, reservations, contracts, expenses, financing and reports.',
      primaryKeyword: 'Fleet rental management software',
      secondaryKeywords: [
        'rental fleet software',
        'vehicle fleet management for rentals',
        'fleet utilization software',
      ],
    },
    relatedSolutions: [
      'vehicle-rental-software',
      'commercial-vehicle-rental-software',
      'corporate-vehicle-rental-software',
    ],
    relatedCountries: ['united-states', 'canada', 'australia'],
    capabilityVerificationStatus: 'VERIFIED',
  }),
  solution({
    solutionId: 'long-term-vehicle-rental',
    slug: 'long-term-vehicle-rental-software',
    solutionName: 'Long-term vehicle rental software',
    proposedPath: '/long-term-vehicle-rental-software',
    vehicleCategories: ['Passenger cars', 'SUVs', 'Vans', 'Commercial vehicles'],
    businessCategories: [
      'Long-term rental businesses',
      'Corporate rental providers',
      'Independent rental agencies',
    ],
    hero: {
      eyebrow: 'Longer-duration rentals',
      headline: 'Keep longer vehicle rentals visible from agreement to return.',
      description:
        'Pevvy helps rental teams manage dates, contracts, customers, payments, deposits, vehicle status and costs in one connected record.',
    },
    challenges: [
      'Longer rental periods make return planning and availability more important.',
      'Recurring operational work still needs a clear contract record.',
      'Managers need to distinguish rental activity from fleet financing.',
    ],
    capabilities: [
      'Record rental periods, contracts, customers, drivers and vehicle status.',
      'Track rental payments and refundable deposits separately.',
      'Review expenses, financing information and operating reports.',
    ],
    workflows: [
      'Set the rental dates and reserve the vehicle.',
      'Keep customer and driver context with the contract.',
      'Review status, return and financial records at completion.',
    ],
    faqs: [
      {
        question: 'Is long-term rental the same as leasing?',
        answer:
          'No. Long-term rental describes a rental period; comprehensive leasing administration is not currently advertised as supported.',
      },
      {
        question: 'Does Pevvy provide recurring customer billing?',
        answer:
          'Recurring subscription billing exists for Pevvy plans, but customer-facing recurring rental billing is not claimed without verification.',
      },
      {
        question: 'Can I record a deposit on a longer rental?',
        answer:
          'The rental workflow supports a refundable deposit record separate from rental revenue.',
      },
      {
        question: 'Can I track vehicle financing too?',
        answer:
          'Internal vehicle financing records are supported, but they are distinct from customer rental contracts.',
      },
    ],
    seo: {
      title: 'Long-term vehicle rental software | Pevvy',
      description:
        'Long-term vehicle rental software for dates, contracts, customers, payments, deposits, vehicle status and operating reports.',
      primaryKeyword: 'Long-term vehicle rental software',
      secondaryKeywords: [
        'long duration car rental software',
        'corporate long term rentals',
        'vehicle rental contracts',
      ],
    },
    relatedSolutions: [
      'vehicle-rental-software',
      'corporate-vehicle-rental-software',
      'van-rental-software',
    ],
    relatedCountries: ['united-states', 'saudi-arabia', 'united-kingdom'],
    capabilityVerificationStatus: 'PARTIALLY_SUPPORTED',
  }),
  solution({
    solutionId: 'pickup-truck-rental',
    slug: 'pickup-truck-rental-software',
    solutionName: 'Pickup truck rental software',
    proposedPath: '/pickup-truck-rental-software',
    vehicleCategories: ['Pickup trucks', 'Utility vehicles', 'Commercial vehicles'],
    businessCategories: [
      'Pickup truck rental companies',
      'Commercial vehicle rental companies',
      'Independent rental agencies',
    ],
    hero: {
      eyebrow: 'Pickup truck rental operations',
      headline: 'Make pickup truck availability and handovers easier to coordinate.',
      description:
        'Pevvy connects pickup truck records with reservations, contracts, drivers, deposits, payments, expenses and reporting.',
    },
    challenges: [
      'Utility vehicles move between personal, trade and commercial demand.',
      'Teams need the right truck and rental dates visible together.',
      'Vehicle costs can be significant across a growing pickup fleet.',
    ],
    capabilities: [
      'Organize pickup vehicles and status in the fleet.',
      'Manage reservations, contracts, customers, drivers, payments and deposits.',
      'Review expenses, financing records and reports by vehicle.',
    ],
    workflows: [
      'Find an available pickup for the requested rental period.',
      'Keep handover and return details with the contract.',
      'Review utilization and costs after the rental.',
    ],
    faqs: [
      {
        question: 'Can pickup trucks be a separate vehicle category?',
        answer:
          'Yes. Vehicle records support categories so operators can organize pickup trucks alongside other fleet types.',
      },
      {
        question: 'Does Pevvy manage towing or load requirements?',
        answer: 'No specialized towing, load or regulatory workflow is claimed.',
      },
      {
        question: 'Can I manage pickup truck deposits?',
        answer:
          'Yes. The existing rental payment model separates refundable deposits from rental charges.',
      },
      {
        question: 'Does this add a new pricing tier?',
        answer: 'No. The existing pricing remains based on fleet size.',
      },
    ],
    seo: {
      title: 'Pickup truck rental software | Pevvy',
      description:
        'Pickup truck rental software for fleet status, reservations, contracts, drivers, deposits, expenses and reporting.',
      primaryKeyword: 'Pickup truck rental software',
      secondaryKeywords: [
        'pickup rental management',
        'utility vehicle rental software',
        'truck rental fleet software',
      ],
    },
    relatedSolutions: [
      'truck-rental-software',
      'commercial-vehicle-rental-software',
      'fleet-rental-management-software',
    ],
    relatedCountries: ['united-states', 'canada', 'australia'],
    capabilityVerificationStatus: 'PARTIALLY_SUPPORTED',
  }),
]

export const solutionSlugs = solutionRegistry.map((entry) => entry.slug)

export function getSolution(slug: string): SolutionMarketingConfig | undefined {
  return solutionRegistry.find((entry) => entry.slug === slug)
}

export const leasingOpportunityRegistry: readonly LeasingOpportunity[] = [
  {
    slug: 'vehicle-leasing-software',
    name: 'Vehicle leasing software',
    status: 'FUTURE_OPPORTUNITY',
    reason:
      'Pevvy records internal vehicle financing, but customer-facing lease administration has not been verified.',
    unsupportedCapabilities: [
      'lease commencement and termination',
      'residual values',
      'buyout options',
      'lease accounting',
    ],
  },
  {
    slug: 'truck-leasing-software',
    name: 'Truck leasing software',
    status: 'FUTURE_OPPORTUNITY',
    reason:
      'Commercial truck leasing workflows are not established as a supported customer-facing product capability.',
    unsupportedCapabilities: [
      'commercial lease schedules',
      'mileage restrictions',
      'lease renewals',
      'early termination',
    ],
  },
]
