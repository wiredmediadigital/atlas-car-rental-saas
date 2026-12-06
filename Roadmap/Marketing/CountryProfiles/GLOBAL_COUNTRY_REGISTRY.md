# Global Country Registry

Status: M0B local registry. All entries are prospective commercial targets only.

Every entry is `DRAFT`, `UNVERIFIED`, `PENDING`, not publication-approved, and excluded from indexing. Currency is market reference information, not confirmation of Pevvy currency support. Country presence does not imply offices, customers, employees, operations, or service territory.

| # | Country | ISO | Slug | Group | Currency | Target cities |
|---:|---|---|---|---:|---|---|
| 1 | United States | US | united-states | 1 | USD | Miami, Orlando, Houston, Los Angeles, Atlanta, Dallas |
| 2 | Canada | CA | canada | 1 | CAD | Toronto, Vancouver, Calgary, Montreal, Ottawa |
| 3 | United Arab Emirates | AE | united-arab-emirates | 1 | AED | Dubai, Abu Dhabi, Sharjah, Ajman, Ras Al Khaimah |
| 4 | United Kingdom | GB | united-kingdom | 1 | GBP | London, Manchester, Birmingham, Edinburgh |
| 5 | Australia | AU | australia | 1 | AUD | Sydney, Melbourne, Brisbane, Perth |
| 6 | South Africa | ZA | south-africa | 1 | ZAR | Johannesburg, Cape Town, Durban, Pretoria |
| 7 | Saudi Arabia | SA | saudi-arabia | 1 | SAR | Riyadh, Jeddah, Dammam |
| 8 | Jamaica | JM | jamaica | 1 | JMD | Kingston, Montego Bay, Ocho Rios |
| 9 | New Zealand | NZ | new-zealand | 1 | NZD | Auckland, Christchurch, Wellington |
| 10 | Ireland | IE | ireland | 1 | EUR | Dublin, Cork, Galway |
| 11 | Nigeria | NG | nigeria | 2 | NGN | Lagos, Abuja, Port Harcourt |
| 12 | Ghana | GH | ghana | 2 | GHS | Accra, Kumasi, Takoradi |
| 13 | Kenya | KE | kenya | 2 | KES | Nairobi, Mombasa, Kisumu |
| 14 | Qatar | QA | qatar | 2 | QAR | Doha, Al Rayyan |
| 15 | Oman | OM | oman | 2 | OMR | Muscat, Salalah |
| 16 | Bahamas | BS | bahamas | 2 | BSD | Nassau, Freeport |
| 17 | Barbados | BB | barbados | 2 | BBD | Bridgetown |
| 18 | Trinidad and Tobago | TT | trinidad-and-tobago | 2 | TTD | Port of Spain, San Fernando |
| 19 | Mauritius | MU | mauritius | 2 | MUR | Port Louis, Grand Baie |
| 20 | Singapore | SG | singapore | 2 | SGD | Singapore |
| 21 | Germany | DE | germany | 3 | EUR | Berlin, Munich, Frankfurt |
| 22 | France | FR | france | 3 | EUR | Paris, Lyon, Nice |
| 23 | Spain | ES | spain | 3 | EUR | Madrid, Barcelona, Malaga |
| 24 | Portugal | PT | portugal | 3 | EUR | Lisbon, Porto, Faro |
| 25 | Italy | IT | italy | 3 | EUR | Rome, Milan, Naples |
| 26 | Mexico | MX | mexico | 3 | MXN | Cancun, Mexico City, Guadalajara |
| 27 | Costa Rica | CR | costa-rica | 3 | CRC | San Jose, Liberia |
| 28 | Malaysia | MY | malaysia | 3 | MYR | Kuala Lumpur, Penang, Johor Bahru |
| 29 | Thailand | TH | thailand | 3 | THB | Bangkok, Phuket, Chiang Mai |
| 30 | Philippines | PH | philippines | 3 | PHP | Manila, Cebu, Davao |

Source of truth: `src/features/marketing/international/registry.ts`. The source validator requires exactly 30 entries, unique ISO codes/slugs, valid state values, supported default languages, and non-indexable non-published entries.

