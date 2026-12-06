# M1.1 leasing capability assessment

Status: leasing pages remain future opportunities. No customer-facing leasing solution page was implemented.

## Evidence reviewed

- `src/types/database.ts`
- `src/features/financing/schemas.ts`
- `src/pages/financing/*`
- financing routes, permissions, migrations, and tests

## Findings

| Leasing capability | Status | Finding |
|---|---|---|
| Leased acquisition method | VERIFIED | Vehicle acquisition data can record a leased method. |
| Lease agreement type | VERIFIED | Financing schemas include a lease agreement type. |
| Leasing company/lender kind | VERIFIED | Lender records support a leasing-company kind. |
| Payment schedules and lender payments | VERIFIED | Existing financing workflows cover schedules and payments. |
| Residual value calculation | NOT_SUPPORTED | No complete customer-facing residual-value workflow was verified. |
| Mileage allowance and overage | NOT_SUPPORTED | No verified allowance/overage workflow was found. |
| Buyout and purchase-option administration | NOT_SUPPORTED | No verified end-of-term buyout workflow was found. |
| Return inspection and condition workflow | NOT_SUPPORTED | No verified lease-return inspection workflow was found. |
| Ownership transfer | NOT_SUPPORTED | No verified customer-facing ownership-transfer workflow was found. |
| Jurisdiction-specific leasing compliance | UNVERIFIED | Requires legal and country review. |

The local registry contains `vehicle-leasing-software` and `truck-leasing-software` only as `FUTURE_OPPORTUNITY` records with unsupported capabilities documented. They are not solution pages, not navigation entries, not sitemap entries, and not indexed.
