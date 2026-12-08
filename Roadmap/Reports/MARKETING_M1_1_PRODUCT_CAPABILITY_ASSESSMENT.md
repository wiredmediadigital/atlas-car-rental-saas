# M1.1 product capability assessment

Status: local implementation evidence only. This report does not approve publication, deployment, or commercial claims.

## Evidence reviewed

- `supabase/migrations/20260813090300_fleet.sql`
- `src/features/vehicles/components/VehicleForm.tsx`
- `src/features/vehicles/schemas.ts`
- `src/types/database.ts`
- `src/pages/vehicles/*`, `src/pages/rentals/*`, `src/pages/calendar/*`, `src/pages/customers/*`, `src/pages/expenses/*`, `src/pages/reports/*`, `src/pages/gps/*`, `src/pages/financing/*`
- Existing vehicle, rental, financing, billing, and authorization tests

## Capability matrix

| Segment or capability | Status | Accurate marketing boundary |
|---|---|---|
| Vehicle records, status, documents, and fleet views | VERIFIED | The product has generic vehicle and fleet operations. |
| Passenger cars and SUVs | VERIFIED | Supported through the generic vehicle/rental model. |
| Vans and trucks | PARTIALLY_SUPPORTED | Can be represented through the generic category field; no category-specific workflow or rule set was found. |
| Luxury and exotic vehicles | PARTIALLY_SUPPORTED | Can be represented as vehicle categories; premium-specific pricing, approvals, or controls were not found. |
| Commercial vehicles and mixed fleets | PARTIALLY_SUPPORTED | Generic vehicle/rental/fleet workflows apply; category-specific entitlements and compliance are not established. |
| Corporate and airport rental operations | PARTIALLY_SUPPORTED | Marketing use cases can describe generic reservation, contract, customer, fleet, and reporting workflows; specialized integrations or legal claims are unverified. |
| Long-term rental operations | PARTIALLY_SUPPORTED | Longer rental periods can use the rental model; dedicated long-term billing/renewal workflows are not established. |
| Pickup trucks | PARTIALLY_SUPPORTED | Representable as a vehicle category; pickup-specific workflow support is not established. |
| Category-specific pricing, entitlements, and workflows | NOT_SUPPORTED | No evidence supports claiming these as implemented. |
| Local legal, tax, payment, or regulatory compliance | UNVERIFIED | Requires country-specific review and owner evidence. |

The M1.1 registry therefore marks solution pages DRAFT and records capability verification per entry. Copy says what the generic product can organize and explicitly avoids specialized category claims.

## Positioning decision

The broad product positioning is `Vehicle Rental & Fleet Management Software`. The homepage basis is `Run your entire vehicle rental business from one place.` and the supporting tagline is `Any vehicle. One connected platform.` Car-specific terms remain in targeted country and car solution SEO where appropriate.

## Preservation

No database schema, API endpoint, billing catalogue, Stripe configuration, authentication flow, or tenant-isolation policy was changed for M1.1.
