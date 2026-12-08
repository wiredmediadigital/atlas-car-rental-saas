import { countryRegistry } from './registry'
import type { CountryFaq, CountryMarketingConfig, CountrySeo } from './types'

export interface CountrySectionContent {
  heading: string
  body: string
  points: readonly string[]
}

export interface PriorityCountryContent {
  slug: string
  flag: string
  seo: CountrySeo
  heroTitle: string
  heroDescription: string
  marketRelevance: string
  vehicleCategories: readonly string[]
  businessCategories: readonly string[]
  useCases: readonly string[]
  rentalOperations: CountrySectionContent
  fleetOperations: CountrySectionContent
  financialOperations: CountrySectionContent
  whyChoose: CountrySectionContent
  faqs: readonly CountryFaq[]
  cities: readonly string[]
}

const section = (
  heading: string,
  body: string,
  points: readonly string[],
): CountrySectionContent => ({ heading, body, points })

const COUNTRY_CATEGORIES: Record<
  string,
  { vehicleCategories: readonly string[]; businessCategories: readonly string[] }
> = {
  'united-states': {
    vehicleCategories: ['Passenger cars', 'SUVs', 'Pickup trucks', 'Commercial vehicles'],
    businessCategories: [
      'Independent rental agencies',
      'Airport operators',
      'Mixed-fleet businesses',
    ],
  },
  canada: {
    vehicleCategories: ['Passenger cars', 'Commercial trucks', 'Cargo vans', 'SUVs'],
    businessCategories: [
      'Independent agencies',
      'Corporate rental providers',
      'Seasonal operators',
    ],
  },
  'united-arab-emirates': {
    vehicleCategories: [
      'Luxury vehicles',
      'Exotic vehicles',
      'Passenger cars',
      'Commercial fleets',
    ],
    businessCategories: [
      'Luxury rental companies',
      'Tourist-oriented operators',
      'Longer-duration rental businesses',
    ],
  },
  'united-kingdom': {
    vehicleCategories: ['Passenger cars', 'Cargo vans', 'Commercial vehicles', 'Mixed fleets'],
    businessCategories: ['Car hire operators', 'Van hire companies', 'Corporate rental providers'],
  },
  australia: {
    vehicleCategories: ['Passenger cars', 'SUVs', 'Pickup trucks', 'Cargo vans'],
    businessCategories: [
      'Tourist-oriented businesses',
      'Independent operators',
      'Growing fleet businesses',
    ],
  },
  'south-africa': {
    vehicleCategories: ['Passenger vehicles', 'SUVs', 'Utility vehicles', 'Commercial fleets'],
    businessCategories: [
      'Tourist-oriented operators',
      'Independent agencies',
      'Commercial fleet businesses',
    ],
  },
  'saudi-arabia': {
    vehicleCategories: ['Passenger cars', 'SUVs', 'Commercial vehicles', 'Mixed fleets'],
    businessCategories: [
      'Corporate rental providers',
      'Growing fleets',
      'Longer-duration rental businesses',
    ],
  },
  jamaica: {
    vehicleCategories: ['Passenger vehicles', 'SUVs', 'Vans', 'Mixed fleets'],
    businessCategories: [
      'Tourist-oriented operators',
      'Airport-oriented businesses',
      'Independent agencies',
    ],
  },
  'new-zealand': {
    vehicleCategories: ['Passenger vehicles', 'SUVs', 'Vans', 'Utility vehicles'],
    businessCategories: ['Tourist-oriented operators', 'Independent businesses', 'Growing fleets'],
  },
  ireland: {
    vehicleCategories: ['Passenger cars', 'Cargo vans', 'Commercial vehicles', 'SUVs'],
    businessCategories: ['Car hire agencies', 'Airport operators', 'Corporate rental providers'],
  },
}

const country = (
  content: Omit<PriorityCountryContent, 'vehicleCategories' | 'businessCategories'>,
): PriorityCountryContent => {
  const categories = COUNTRY_CATEGORIES[content.slug]
  if (!categories) throw new Error(`Missing vehicle categories for ${content.slug}`)
  return { ...content, ...categories }
}

export const priorityCountryContent: readonly PriorityCountryContent[] = [
  country({
    slug: 'united-states',
    flag: '🇺🇸',
    seo: {
      title: 'Car rental management software for US operators | Pevvy',
      description:
        'Run an independent, airport, or growing US rental fleet with connected reservations, contracts, vehicles, customers, payments, and reporting in Pevvy.',
      primaryKeyword: 'Car rental management software USA',
      secondaryKeywords: ['US rental fleet software', 'airport rental operations software'],
    },
    heroTitle: 'Car rental management software for rental businesses in the United States',
    heroDescription:
      'Keep reservations, rental contracts, vehicles, customers, payments, and daily operations together as your US fleet grows.',
    marketRelevance:
      'US rental operators often coordinate airport demand, independent bookings, and changing fleet availability across more than one location or channel. Pevvy gives the team one operational view of reservations, vehicles, contracts, customers, and financial activity without requiring a separate spreadsheet for each handoff.',
    useCases: [
      'Independent rental agencies managing a local fleet',
      'Airport-oriented operators coordinating frequent pickups and returns',
      'Growing fleets that need consistent availability and staff access',
      'Corporate and longer-term rentals that need clear contract history',
    ],
    rentalOperations: section(
      'Keep every US rental moving from reservation to return',
      'A connected rental lifecycle gives the counter team the customer, driver, vehicle, dates, payment, and contract context at the moment it is needed.',
      [
        'Reservations and rental contracts',
        'Customer and driver records',
        'Pickup, active rental, and return stages',
      ],
    ),
    fleetOperations: section(
      'See what is available before the next booking',
      'Fleet status and the booking calendar provide a shared view for teams handling airport turns, local reservations, and scheduled returns.',
      [
        'Vehicle status and documentation',
        'Booking calendar and availability',
        'Upcoming pickups, returns, and reminders',
      ],
    ),
    financialOperations: section(
      'Make the fleet easier to understand financially',
      'Pevvy keeps rental revenue, security deposits, expenses, financing agreements, and reports in the same workspace as the operations that create them.',
      [
        'Rental payments and security deposits',
        'Expenses and vehicle financing',
        'Reports by period and vehicle',
      ],
    ),
    whyChoose: section(
      'A practical operating system for a growing US fleet',
      'Pevvy keeps the whole team working from the same records while leaving each agency in control of its workflows and staff access.',
      [
        'Every module included',
        'Priced by fleet size',
        'GPS tracking when a provider is connected',
      ],
    ),
    faqs: [
      {
        question: 'Can a small US rental agency start with Pevvy?',
        answer:
          'Yes. The existing plans are organized by fleet size, and the same rental, fleet, customer, payment, and reporting workspace can support a smaller operation.',
      },
      {
        question: 'Can we manage airport pickups and returns?',
        answer:
          'Pevvy supports reservations, booking calendars, vehicle availability, rental contracts, and pickup and return stages. Airport-specific local requirements still need separate review.',
      },
      {
        question: 'Does Pevvy change the listed subscription prices for the United States?',
        answer:
          'No. Country pages reuse the authoritative Pevvy pricing component. They do not introduce country-specific prices or currency conversion.',
      },
      {
        question: 'Can staff have different access?',
        answer:
          'Yes. Team roles and permissions are part of the existing product, so agencies can give staff the access appropriate to their work.',
      },
      {
        question: 'Does this page confirm US tax or payment-provider compliance?',
        answer:
          'No. Local tax, payment, legal, and compliance suitability remain separate review requirements.',
      },
    ],
    cities: ['Miami', 'Orlando', 'Houston', 'Dallas', 'Atlanta', 'Los Angeles'],
  }),
  country({
    slug: 'canada',
    flag: '🇨🇦',
    seo: {
      title: 'Car rental software for Canadian rental businesses | Pevvy',
      description:
        'Coordinate Canadian rental reservations, fleet availability, contracts, customers, payments, expenses, and reporting from one Pevvy workspace.',
      primaryKeyword: 'Car rental software Canada',
      secondaryKeywords: ['Canadian fleet management software', 'car hire operations Canada'],
    },
    heroTitle: 'Car rental software for rental businesses in Canada',
    heroDescription:
      'Give your team one clear place to coordinate reservations, contracts, fleet availability, customer records, and rental operations across Canada.',
    marketRelevance:
      'Canadian operators may balance city-based demand, seasonal travel, changing weather conditions, and fleets spread across several markets. Pevvy helps the team coordinate what is booked, what is available, and what needs attention while keeping the rental record connected to its vehicle and customer.',
    useCases: [
      'Independent agencies serving local and seasonal demand',
      'Corporate rental operators coordinating repeat bookings',
      'Multi-market fleets sharing availability and schedules',
      'Tourist-oriented businesses preparing vehicles for peak periods',
    ],
    rentalOperations: section(
      'Keep reservations and contracts together through the season',
      'From a first reservation to a completed return, the team can see the customer, driver, vehicle, dates, and contract status in one rental record.',
      [
        'Reservation and contract history',
        'Vehicle availability before confirmation',
        'Customer and driver details on the rental',
      ],
    ),
    fleetOperations: section(
      'Plan the fleet around changing demand',
      'A shared calendar and fleet view help Canadian teams organize handoffs, scheduled returns, vehicle status, and documentation as the season changes.',
      [
        'Fleet status and vehicle documents',
        'Calendar-based scheduling',
        'Operational reminders for upcoming work',
      ],
    ),
    financialOperations: section(
      'Connect rental activity to operating reports',
      'Payments, deposits, expenses, financing, and reports live beside the rentals and vehicles that make them meaningful.',
      [
        'Payment and deposit records',
        'Operating expenses and financing',
        'Reports for the agency and its vehicles',
      ],
    ),
    whyChoose: section(
      'One workspace for Canadian rental operations',
      'Pevvy gives owners and staff the same source of truth for the fleet, the rental desk, and the business records behind each booking.',
      ['Every module included', 'Priced by fleet size', 'Staff roles and permissions included'],
    ),
    faqs: [
      {
        question: 'Can we use Pevvy for a seasonal rental fleet?',
        answer:
          "Pevvy provides reservations, vehicle availability, calendar scheduling, contracts, customers, payments, and reports for the operating workflow. Seasonal business planning remains the agency's responsibility.",
      },
      {
        question: 'Does Pevvy provide Canadian tax support?',
        answer:
          'This preview does not claim tax, regulatory, or local payment-provider support. Those topics require separate commercial and compliance review.',
      },
      {
        question: 'Can a Canadian agency keep its own billing currency?',
        answer:
          'The country page uses the existing authoritative pricing and billing configuration. It does not add country-specific prices or currency conversion.',
      },
      {
        question: 'Can several staff members work from the same fleet?',
        answer:
          "Yes. Team access and roles are supported by the existing product, with permissions that can be matched to each person's work.",
      },
      {
        question: 'Can we track security deposits?',
        answer:
          'Security deposits are represented in the existing rental payment workflow; the page does not make a local legal or banking claim.',
      },
    ],
    cities: ['Toronto', 'Vancouver', 'Calgary', 'Montreal', 'Ottawa'],
  }),
  country({
    slug: 'united-arab-emirates',
    flag: '🇦🇪',
    seo: {
      title: 'Car rental software for UAE operators | Pevvy',
      description:
        'Manage luxury, tourist, daily, and monthly rental operations in the UAE with Pevvy reservations, fleet scheduling, contracts, customers, payments, and reporting.',
      primaryKeyword: 'Rent a car software Dubai',
      secondaryKeywords: ['UAE car rental management', 'luxury rental fleet software'],
    },
    heroTitle: 'Car rental management software for rental businesses in the UAE',
    heroDescription:
      'Coordinate daily and monthly rentals, premium vehicles, customer records, contracts, availability, and fleet operations from one connected workspace.',
    marketRelevance:
      'UAE rental businesses may serve visitors, residents, corporate customers, and premium vehicle demand with different rental durations and handoff patterns. Pevvy keeps those reservations connected to vehicle status, contracts, payments, and the team schedule so operators can work from a consistent operational record.',
    useCases: [
      'Luxury vehicle rental companies managing premium fleets',
      'Tourist-oriented operators organizing short bookings',
      'Daily and monthly rental teams managing different durations',
      'Growing agencies coordinating staff and vehicle handoffs',
    ],
    rentalOperations: section(
      'Give every UAE booking a clear operational trail',
      'Rental records connect the reservation, contract, customer, driver, vehicle, payment, pickup, and return so staff can see the current stage.',
      [
        'Daily and longer-term reservations',
        'Rental contracts and customer records',
        'Pickup and return lifecycle',
      ],
    ),
    fleetOperations: section(
      'Keep premium vehicles visible and scheduled',
      'Fleet status and calendar views help the team see which vehicles are available, booked, returning, or awaiting attention.',
      [
        'Vehicle status and documentation',
        'Booking calendar for the fleet',
        'Scheduling and operational reminders',
      ],
    ),
    financialOperations: section(
      'Keep payments and operating costs beside the fleet',
      'Pevvy brings rental payments, security deposits, expenses, financing agreements, and reports into the same operating workspace.',
      [
        'Rental payments and deposits',
        'Expenses and financing records',
        'Business reports without a separate ledger',
      ],
    ),
    whyChoose: section(
      'Built around the way rental teams actually work',
      'Pevvy is a connected workspace for rental operations, not a promise of local legal, payment, tax, or residency support.',
      [
        'Every module included',
        'Priced by fleet size',
        'GPS tracking when a provider is connected',
      ],
    ),
    faqs: [
      {
        question: 'Can Pevvy support daily and monthly rental workflows?',
        answer:
          'Pevvy supports reservations, contracts, customer records, vehicle availability, payments, and rental lifecycle tracking. Local contract and regulatory requirements require separate review.',
      },
      {
        question: 'Is this page a claim that Pevvy has a Dubai office?',
        answer:
          'No. Dubai and the other listed cities are prospective commercial markets, not Pevvy office or service-territory claims.',
      },
      {
        question: 'Can we manage a luxury vehicle fleet?',
        answer:
          'The existing fleet, rental, calendar, customer, contract, and reporting modules can be used for premium fleets. No separate luxury-specific module is being claimed.',
      },
      {
        question: 'Does Pevvy provide UAE tax or payment compliance?',
        answer:
          'No such claim is made here. Tax, payment, legal, privacy, and compliance suitability remain publication prerequisites.',
      },
      {
        question: 'Are UAE-specific prices available?',
        answer:
          'No. The page reuses the existing Pevvy pricing component and does not hardcode country prices or introduce currency conversion.',
      },
    ],
    cities: ['Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman'],
  }),
  country({
    slug: 'united-kingdom',
    flag: '🇬🇧',
    seo: {
      title: 'Car hire management software for UK operators | Pevvy',
      description:
        'Run UK car hire operations with Pevvy reservations, rental contracts, fleet scheduling, customer records, payments, expenses, and reporting.',
      primaryKeyword: 'Car hire management software UK',
      secondaryKeywords: ['UK rental fleet software', 'car hire booking management'],
    },
    heroTitle: 'Car hire management software for rental businesses in the UK',
    heroDescription:
      'Bring bookings, hire agreements, vehicles, customers, payments, and day-to-day fleet work into one practical workspace for your UK team.',
    marketRelevance:
      'UK hire operators often combine local reservations, airport handoffs, business customers, and independent fleet operations. Pevvy provides a shared operational view of bookings, contracts, vehicle availability, staff access, and reports without requiring the team to reconcile separate records after every handoff.',
    useCases: [
      'Independent car hire operators serving local customers',
      'Airport and station-oriented rental teams',
      'Corporate hire operators managing repeat reservations',
      'Growing fleets coordinating vehicles across staff schedules',
    ],
    rentalOperations: section(
      'Keep hire agreements connected to each booking',
      'The rental lifecycle holds the reservation, customer, driver, vehicle, payment, contract, pickup, and return context together.',
      [
        'Reservations and rental contracts',
        'Customer and driver management',
        'Rental status from pickup through return',
      ],
    ),
    fleetOperations: section(
      'See the fleet and calendar in one view',
      'The team can use vehicle status, documentation, availability, and the booking calendar to plan the next handoff with fewer disconnected lists.',
      [
        'Fleet visibility and documents',
        'Calendar scheduling',
        'Reminders for upcoming operational work',
      ],
    ),
    financialOperations: section(
      'Understand the operating result behind hire activity',
      'Pevvy keeps payments, security deposits, expenses, vehicle financing, and business reports connected to the fleet and rental activity.',
      [
        'Rental payments and security deposits',
        'Fleet expenses and financing',
        'Reports by period and vehicle',
      ],
    ),
    whyChoose: section(
      'A connected workspace for UK hire teams',
      'Use the product modules you need from one account, with pricing organized around fleet size instead of separate add-ons.',
      ['Every module included', 'Priced by fleet size', 'Existing roles and permissions'],
    ),
    faqs: [
      {
        question: 'Does Pevvy support car hire contracts?',
        answer:
          'Yes. The existing product creates rental contracts from rental records and keeps the renter and driver context connected to the booking.',
      },
      {
        question: 'Can UK staff access only the areas they need?',
        answer:
          'Yes. Team roles and permissions are part of the existing product; the page does not grant access beyond those controls.',
      },
      {
        question: 'Does the UK page change the pricing plans?',
        answer:
          'No. It reuses the authoritative pricing component, including the existing monthly, annual, trial, and billing configuration.',
      },
      {
        question: 'Does Pevvy provide UK regulatory or tax compliance?',
        answer:
          'No. This local preview uses verified product capabilities and does not claim UK-specific legal, tax, payment, or regulatory compliance.',
      },
      {
        question: 'Can an independent operator start with a small fleet?',
        answer:
          'Yes. The plan structure is based on fleet size, and the same core workspace supports reservations, vehicles, customers, payments, and reporting.',
      },
    ],
    cities: ['London', 'Manchester', 'Birmingham', 'Edinburgh'],
  }),
  country({
    slug: 'australia',
    flag: '🇦🇺',
    seo: {
      title: 'Car rental software for Australian operators | Pevvy',
      description:
        'Coordinate Australian tourist and independent rental fleets with Pevvy reservations, vehicles, contracts, schedules, customers, payments, and reports.',
      primaryKeyword: 'Car rental software Australia',
      secondaryKeywords: ['Australian fleet rental software', 'tourist car rental operations'],
    },
    heroTitle: 'Car rental software for rental businesses in Australia',
    heroDescription:
      'Manage tourist bookings, independent fleets, customer records, contracts, vehicle schedules, and rental operations from one connected Pevvy workspace.',
    marketRelevance:
      'Australian operators may manage long distances between markets, tourist demand, airport activity, and vehicles that need careful scheduling between bookings. Pevvy helps the team keep the booking calendar, fleet status, rental contracts, customers, payments, and reports aligned across the working day.',
    useCases: [
      'Tourist-oriented rental businesses planning high-turnover bookings',
      'Independent operators managing a local or regional fleet',
      'Airport rental teams coordinating pickups and returns',
      'Growing fleets that need shared schedules and visibility',
    ],
    rentalOperations: section(
      'Keep tourist bookings clear from reservation to return',
      'Pevvy keeps the customer, driver, vehicle, dates, contract, payment, and rental stage together so the next handoff is easy to understand.',
      [
        'Reservations and contract records',
        'Customer and driver context',
        'Pickup, active rental, and return stages',
      ],
    ),
    fleetOperations: section(
      'Schedule a fleet across a wide operating footprint',
      'Vehicle status, documentation, availability, and the calendar help the team plan handoffs and see what is committed before confirming another rental.',
      [
        'Fleet status and documentation',
        'Booking calendar and availability',
        'Reminders for upcoming returns',
      ],
    ),
    financialOperations: section(
      'Connect every rental to the business records around it',
      'Payments, deposits, expenses, financing, and reports share the same workspace as the fleet and rental lifecycle.',
      [
        'Payment and deposit tracking',
        'Expenses and vehicle financing',
        'Reporting by period and vehicle',
      ],
    ),
    whyChoose: section(
      'A calmer operating view for Australian fleets',
      'Pevvy brings the work of the rental desk, fleet team, and business owner into one product without inventing unsupported local claims.',
      [
        'Every module included',
        'Priced by fleet size',
        'GPS tracking when a provider is connected',
      ],
    ),
    faqs: [
      {
        question: 'Can Pevvy support tourist rental operations?',
        answer:
          'Yes. Reservations, contracts, fleet availability, calendars, customers, payments, and reports are existing product capabilities. Tourism-specific obligations require separate review.',
      },
      {
        question: 'Can we see vehicle availability before accepting a booking?',
        answer:
          'The existing rental and calendar workflows use vehicle availability and prevent conflicting rental records through the product controls.',
      },
      {
        question: 'Does the Australia page include Australian dollar pricing?',
        answer:
          'No. Pricing is the existing authoritative Pevvy pricing, without country-specific prices or currency conversion.',
      },
      {
        question: 'Can staff use the same workspace?',
        answer:
          'Yes. Team access and role-based permissions are supported by the existing product.',
      },
      {
        question: 'Does Pevvy claim Australian tax or privacy compliance?',
        answer:
          'No. This page deliberately avoids unsupported tax, legal, privacy, payment, and regulatory claims.',
      },
    ],
    cities: ['Sydney', 'Melbourne', 'Brisbane', 'Perth'],
  }),
  country({
    slug: 'south-africa',
    flag: '🇿🇦',
    seo: {
      title: 'Car rental management software for South Africa | Pevvy',
      description:
        'Run South African tourist and independent rental operations with Pevvy fleet visibility, reservations, contracts, customer records, payments, and reports.',
      primaryKeyword: 'Car rental management software South Africa',
      secondaryKeywords: ['South Africa fleet rental software', 'tourist car hire management'],
    },
    heroTitle: 'Car rental management software for rental businesses in South Africa',
    heroDescription:
      'Keep tourist bookings, independent rental operations, fleet scheduling, contracts, customers, and business reporting connected in Pevvy.',
    marketRelevance:
      'South African rental operators may serve tourism, local demand, and airport-oriented journeys while keeping vehicles ready across different schedules. Pevvy helps the team coordinate reservations, vehicle status, rental contracts, customer records, payments, and reminders from the same workspace.',
    useCases: [
      'Tourist rental businesses coordinating planned journeys',
      'Independent agencies managing a local fleet',
      'Airport-oriented teams handling repeated handoffs',
      'Operators growing their fleet and staff workflows',
    ],
    rentalOperations: section(
      'Keep each rental record ready for the next handoff',
      'Reservation, contract, customer, driver, vehicle, payment, pickup, and return details stay together instead of being scattered across separate lists.',
      [
        'Rental reservations and contracts',
        'Customer and driver records',
        'Lifecycle visibility from pickup to return',
      ],
    ),
    fleetOperations: section(
      'Make fleet status part of the booking conversation',
      'The calendar and vehicle view give operators a clearer way to see availability, documentation, scheduled work, and upcoming returns.',
      ['Vehicle status and documents', 'Booking calendar and scheduling', 'Operational reminders'],
    ),
    financialOperations: section(
      'See the operating story behind the fleet',
      'Rental payments and deposits sit alongside expenses, financing, and reports so owners can review the activity that drives the business.',
      ['Rental payments and deposits', 'Expenses and financing', 'Reports by period and vehicle'],
    ),
    whyChoose: section(
      'A shared workspace for the rental team',
      'Pevvy combines the operating modules an agency needs while keeping local market, payment, tax, and compliance questions open for review.',
      ['Every module included', 'Priced by fleet size', 'Role-based team access'],
    ),
    faqs: [
      {
        question: 'Can a tourist rental operator use Pevvy?',
        answer:
          'Yes. The existing product supports reservations, rental contracts, fleet scheduling, customers, payments, and reporting; local tourism or regulatory requirements are separate reviews.',
      },
      {
        question: 'Can we manage airport-oriented rentals?',
        answer:
          'Pevvy supports the underlying reservation, vehicle, customer, contract, pickup, and return workflow. It does not claim airport-specific permits or service arrangements.',
      },
      {
        question: 'Are South African prices or payment providers included?',
        answer:
          'No. The page reuses existing global pricing and does not claim local currency, payment, tax, or regulatory support.',
      },
      {
        question: 'Can team members have limited access?',
        answer:
          "Yes. Existing roles and permissions allow an agency to match access to each person's job.",
      },
      {
        question: 'Can reports be reviewed by vehicle?',
        answer:
          'The existing reports and fleet records provide vehicle-related operating visibility; this page does not promise a country-specific accounting treatment.',
      },
    ],
    cities: ['Johannesburg', 'Cape Town', 'Durban', 'Pretoria'],
  }),
  country({
    slug: 'saudi-arabia',
    flag: '🇸🇦',
    seo: {
      title: 'Car rental software for Saudi Arabian operators | Pevvy',
      description:
        'Coordinate growing Saudi rental fleets, corporate bookings, long-term rentals, contracts, vehicles, customers, payments, and reporting in Pevvy.',
      primaryKeyword: 'Car rental software Saudi Arabia',
      secondaryKeywords: ['Saudi rental fleet management', 'corporate car rental software'],
    },
    heroTitle: 'Car rental software for rental businesses in Saudi Arabia',
    heroDescription:
      'Run growing fleets, corporate bookings, longer rentals, contracts, customers, payments, and daily vehicle operations from one connected workspace.',
    marketRelevance:
      'Saudi rental operators may combine growing fleets with corporate demand and longer rental periods that require reliable contract history and vehicle scheduling. Pevvy keeps the rental lifecycle, fleet availability, customer records, payments, and reports connected so the team can work from the same operational facts.',
    useCases: [
      'Growing rental fleets building consistent daily operations',
      'Corporate rental teams managing repeat bookings',
      'Long-term rental operators tracking contracts and returns',
      'Independent businesses coordinating staff and vehicles',
    ],
    rentalOperations: section(
      'Keep longer rentals and corporate bookings organized',
      'The rental record gives staff the dates, customer, driver, vehicle, contract, payment, and current lifecycle stage in one place.',
      [
        'Reservations and rental contracts',
        'Customer and driver management',
        'Lifecycle tracking through return',
      ],
    ),
    fleetOperations: section(
      'Make fleet growth easier to schedule',
      'Pevvy provides shared fleet and calendar views for availability, documentation, booked vehicles, and upcoming operational work.',
      ['Vehicle status and documents', 'Calendar and availability', 'Scheduling and reminders'],
    ),
    financialOperations: section(
      'Keep operational and financial records connected',
      'Payments, deposits, expenses, financing agreements, and reports are part of the same workspace as the rentals that create them.',
      [
        'Rental payments and deposits',
        'Expenses and financing',
        'Business reporting by vehicle and period',
      ],
    ),
    whyChoose: section(
      'A connected foundation for fleet growth',
      'Pevvy gives owners and teams a single product foundation while leaving local commercial and compliance approval to the proper review process.',
      [
        'Every module included',
        'Priced by fleet size',
        'GPS tracking when connected to a provider',
      ],
    ),
    faqs: [
      {
        question: 'Can Pevvy support long-term rentals?',
        answer:
          'Pevvy supports rental dates, contracts, customers, vehicles, payments, and lifecycle tracking. Country-specific contractual and regulatory requirements remain separate review items.',
      },
      {
        question: 'Can a corporate rental team share booking information?',
        answer:
          'Yes. Existing team access, customer records, contracts, and rental views support coordinated work for an agency.',
      },
      {
        question: 'Does this page claim Saudi legal or tax support?',
        answer:
          'No. It uses verified product capabilities and does not claim local legal, tax, payment, privacy, or data-residency support.',
      },
      {
        question: 'Can a growing fleet use the same plans?',
        answer:
          'Yes. Pevvy pricing is organized by fleet size and the page reuses the existing pricing component without separate country prices.',
      },
      {
        question: 'Are Riyadh and Jeddah Pevvy offices?',
        answer:
          'No. Listed cities are prospective markets for content review, not physical offices or service-territory claims.',
      },
    ],
    cities: ['Riyadh', 'Jeddah', 'Dammam'],
  }),
  country({
    slug: 'jamaica',
    flag: '🇯🇲',
    seo: {
      title: 'Car rental management software for Jamaica | Pevvy',
      description:
        'Manage Jamaican tourist, airport-oriented, and independent rental operations with Pevvy reservations, contracts, fleet scheduling, payments, and reports.',
      primaryKeyword: 'Car rental management software Jamaica',
      secondaryKeywords: ['Jamaica tourist rental software', 'airport car rental operations'],
    },
    heroTitle: 'Car rental management software for rental businesses in Jamaica',
    heroDescription:
      'Coordinate tourist bookings, airport handoffs, independent fleet operations, contracts, customers, payments, and vehicle scheduling in Pevvy.',
    marketRelevance:
      'Jamaican rental agencies may organize tourist demand, airport-oriented handoffs, and independent fleets where a clear record of the vehicle, driver, customer, and return plan matters. Pevvy brings the booking, contract, calendar, payment, and fleet details into one operational view.',
    useCases: [
      'Tourist-oriented rental businesses preparing frequent bookings',
      'Airport-oriented teams coordinating pickup and return',
      'Independent agencies managing a local fleet',
      'Growing operators adding vehicles and staff',
    ],
    rentalOperations: section(
      'Keep tourist rentals clear from booking to return',
      'Pevvy connects the reservation, contract, customer, driver, vehicle, payment, and return details the team needs for a smooth handoff.',
      [
        'Reservations and rental contracts',
        'Customer and driver details',
        'Pickup, active rental, and return stages',
      ],
    ),
    fleetOperations: section(
      'Coordinate airport handoffs with fleet visibility',
      'The calendar and fleet status view help operators plan vehicles, returns, documents, and the next reservation without relying on disconnected notes.',
      [
        'Vehicle status and documents',
        'Booking calendar and scheduling',
        'Reminders for upcoming work',
      ],
    ),
    financialOperations: section(
      'Keep rental activity and business records together',
      'Pevvy brings rental payments, deposits, expenses, financing, and reports into the same workspace as the fleet.',
      ['Rental payments and deposits', 'Expenses and financing', 'Reports for operating review'],
    ),
    whyChoose: section(
      'A simple connected foundation for the rental desk',
      'Pevvy helps the team work from shared records while making no unsupported claim about local offices, currency, tax, or tourism compliance.',
      ['Every module included', 'Priced by fleet size', 'Team roles and permissions'],
    ),
    faqs: [
      {
        question: 'Can a Jamaican tourist rental agency use Pevvy?',
        answer:
          'Yes. The product supports reservations, contracts, vehicles, customers, payments, scheduling, and reports. Local tourism and legal requirements remain separate reviews.',
      },
      {
        question: 'Can the team manage airport-oriented pickup and returns?',
        answer:
          'Pevvy supports the underlying booking, vehicle, customer, contract, pickup, and return workflow, but does not claim airport permissions or local service arrangements.',
      },
      {
        question: 'Does Pevvy offer Jamaican-dollar pricing?',
        answer:
          'No country-specific pricing or currency conversion is introduced. The page uses the existing authoritative pricing component.',
      },
      {
        question: 'Can several staff members share the same rental records?',
        answer:
          "Yes. Existing team roles and permissions support shared work with access matched to each person's role.",
      },
      {
        question: 'Does the page confirm Jamaican tax or payment compliance?',
        answer:
          'No. Those are publication prerequisites and are intentionally not claimed in this preview.',
      },
    ],
    cities: ['Kingston', 'Montego Bay', 'Ocho Rios'],
  }),
  country({
    slug: 'new-zealand',
    flag: '🇳🇿',
    seo: {
      title: 'Car rental software for New Zealand operators | Pevvy',
      description:
        'Run New Zealand tourist and independent rental fleets with Pevvy reservations, contracts, vehicle scheduling, customers, payments, expenses, and reports.',
      primaryKeyword: 'Car rental software New Zealand',
      secondaryKeywords: ['New Zealand tourist rental software', 'fleet scheduling for car hire'],
    },
    heroTitle: 'Car rental software for rental businesses in New Zealand',
    heroDescription:
      'Keep tourist bookings, independent fleets, vehicle schedules, rental contracts, customers, payments, and reporting connected in Pevvy.',
    marketRelevance:
      'New Zealand operators may prepare vehicles for visitor itineraries, manage reservations across changing schedules, and coordinate returns before the next booking. Pevvy gives the team a shared view of the rental lifecycle, fleet availability, vehicle records, payments, and reports.',
    useCases: [
      'Tourist rental operators preparing vehicles for itineraries',
      'Independent agencies managing a regional fleet',
      'Teams coordinating vehicle scheduling and returns',
      'Growing operators needing shared records for staff',
    ],
    rentalOperations: section(
      'Keep each visitor booking connected to its vehicle',
      'Reservations, contracts, customers, drivers, payments, pickup, active hire, and return remain part of one rental lifecycle.',
      [
        'Reservations and rental contracts',
        'Customer and driver records',
        'Lifecycle status from pickup to return',
      ],
    ),
    fleetOperations: section(
      'Plan vehicle availability around the next itinerary',
      'Fleet and calendar views give the team a practical way to see what is booked, available, returning, and due for attention.',
      [
        'Vehicle status and documents',
        'Calendar scheduling',
        'Upcoming pickup and return reminders',
      ],
    ),
    financialOperations: section(
      'Review the business behind the booking calendar',
      'Rental payments, deposits, expenses, financing, and reports are connected to the vehicles and rentals they describe.',
      ['Payment and deposit records', 'Expenses and financing', 'Reports by period and vehicle'],
    ),
    whyChoose: section(
      'One place for visitor rentals and fleet work',
      'Pevvy provides the operational modules a rental agency needs, while local claims remain subject to separate review.',
      [
        'Every module included',
        'Priced by fleet size',
        'GPS tracking when a provider is connected',
      ],
    ),
    faqs: [
      {
        question: 'Can a New Zealand tourist operator manage visitor rentals?',
        answer:
          'Yes. Pevvy supports the product workflow around reservations, contracts, vehicles, customers, payments, schedules, and reports. Local visitor or regulatory requirements require separate review.',
      },
      {
        question: 'Can we schedule vehicles for the next booking?',
        answer:
          'The existing calendar, availability, vehicle status, and rental lifecycle tools support planning the next handoff.',
      },
      {
        question: 'Does this page add New Zealand pricing?',
        answer:
          'No. Pricing remains the existing authoritative Pevvy pricing with no country-specific hardcoding or currency conversion.',
      },
      {
        question: 'Can staff access be limited by role?',
        answer: 'Yes. Team roles and permissions are already part of the product.',
      },
      {
        question: 'Does Pevvy claim New Zealand tax or privacy compliance?',
        answer:
          'No. The page avoids unsupported local tax, privacy, payment, legal, and compliance claims.',
      },
    ],
    cities: ['Auckland', 'Christchurch', 'Wellington'],
  }),
  country({
    slug: 'ireland',
    flag: '🇮🇪',
    seo: {
      title: 'Car hire software for Irish rental businesses | Pevvy',
      description:
        'Coordinate Irish car hire agencies, airport rentals, independent fleets, contracts, customers, payments, vehicle schedules, and reports with Pevvy.',
      primaryKeyword: 'Car hire software Ireland',
      secondaryKeywords: ['Irish rental fleet software', 'airport car hire management'],
    },
    heroTitle: 'Car hire software for rental businesses in Ireland',
    heroDescription:
      'Bring reservations, hire contracts, vehicles, customers, payments, schedules, and fleet operations into one connected Pevvy workspace.',
    marketRelevance:
      'Irish car hire agencies may combine airport traffic, local reservations, and independent fleet operations while keeping vehicles ready for the next customer. Pevvy helps the team coordinate bookings, contracts, customer details, vehicle availability, payments, and reports without losing the thread between the desk and the fleet.',
    useCases: [
      'Car hire agencies serving airport and visitor demand',
      'Independent operators managing a local fleet',
      'Teams coordinating repeat corporate bookings',
      'Growing fleets that need consistent staff workflows',
    ],
    rentalOperations: section(
      'Keep car hire contracts connected to each reservation',
      'The rental record brings together the customer, driver, vehicle, dates, payment, contract, pickup, and return stage.',
      [
        'Reservations and hire contracts',
        'Customer and driver management',
        'Lifecycle tracking through return',
      ],
    ),
    fleetOperations: section(
      'Make the next airport or local handoff visible',
      'Vehicle status, documentation, calendar scheduling, and reminders give the team a shared view of what is committed and what needs attention.',
      [
        'Fleet visibility and documents',
        'Booking calendar and availability',
        'Scheduling and reminders',
      ],
    ),
    financialOperations: section(
      'Review revenue, costs, and vehicles together',
      'Pevvy keeps payments, security deposits, expenses, financing, and reports beside the rentals and vehicles that drive them.',
      ['Rental payments and deposits', 'Expenses and financing', 'Reports by period and vehicle'],
    ),
    whyChoose: section(
      'A connected workspace for Irish car hire teams',
      'Pevvy combines the operational modules without fabricating local payment, tax, legal, or regulatory support.',
      ['Every module included', 'Priced by fleet size', 'Role-based access for staff'],
    ),
    faqs: [
      {
        question: 'Can an Irish airport rental agency use Pevvy?',
        answer:
          'Yes. Pevvy supports reservations, contracts, vehicles, customers, payments, calendars, and reports. Airport-specific and local compliance requirements remain separate reviews.',
      },
      {
        question: 'Can we manage independent and corporate bookings together?',
        answer:
          'Yes. The same rental, customer, contract, vehicle, and payment workflows can support different booking types in one agency workspace.',
      },
      {
        question: 'Does Pevvy provide euro pricing for Ireland?',
        answer:
          'No country-specific pricing is introduced. The page reuses the existing authoritative pricing component without currency conversion.',
      },
      {
        question: 'Can staff have limited access to financial areas?',
        answer:
          "Yes. Existing team roles and permissions are designed to match access to the person's work.",
      },
      {
        question: 'Does the page claim Irish tax or legal compliance?',
        answer:
          'No. This controlled preview uses supported product claims and does not claim local tax, legal, privacy, payment, or regulatory compliance.',
      },
    ],
    cities: ['Dublin', 'Cork', 'Galway'],
  }),
] as const

export const priorityCountrySlugs = priorityCountryContent.map((country) => country.slug)

export function getPriorityCountryContent(slug: string): PriorityCountryContent | undefined {
  return priorityCountryContent.find((country) => country.slug === slug)
}

export function buildPreviewCountry(
  slug: string,
  registry: readonly CountryMarketingConfig[] = countryRegistry,
): CountryMarketingConfig | undefined {
  const base = registry.find((country) => country.countrySlug === slug)
  const content = getPriorityCountryContent(slug)
  if (!base || !content) return undefined

  return {
    ...base,
    cities: [...content.cities],
    publicationStatus: 'DRAFT',
    indexingEligible: false,
    seo: { ...content.seo },
    content: {
      ...base.content,
      heroTitle: content.heroTitle,
      heroDescription: content.heroDescription,
      marketOverview: content.marketRelevance,
      businessUseCases: [...content.useCases],
      faqs: [...content.faqs],
    },
    approval: {
      ...base.approval,
      contentReviewed: false,
      technicalValidated: false,
      commercialReviewed: false,
      publicationApproved: false,
      approvedBy: null,
      approvedAt: null,
      languageApprovals: {},
    },
    approvalEvidence: [],
  }
}
