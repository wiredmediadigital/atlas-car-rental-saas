# Marketing M1.2A Provider and Security Validation Report

Date: 2026-12-06

## Scope and result

Status: **PARTIAL**.

Focused validation covered 9 files and 175 tests with 0 failures:

- App, public routes, guards, pricing, environment/configuration: 5 files / 79 tests.
- Public booking routes: 2 files / 28 tests.
- Pricing behavior: 2 files / 68 tests.

The public marketing path uses the static public provider when configuration is absent; protected routes continue through the existing configuration/authentication gate. Help, legal, booking, country, and public marketing routes were checked for public rendering boundaries. Public booking uses the existing public Edge Function fetch path.

## Preserved boundaries

No auth, billing, database, migration, RLS, customer-data, or deployment workflow source changes were made in M1.2A. Secret scanning found no credentials; the only matching fixture was the deliberate value `ref: 'example'`.

## Limitations

- A valid-configuration homepage still sits under the existing AuthProvider/session path; a hung auth request may leave that state loading. Blocked-network browser behavior is unverified.
- The public allowlist accepts some trailing arbitrary paths before router not-found handling. This is a low-severity path-shape hardening item.
- Tenant isolation remains dependent on existing database/RLS controls. Hosted cross-tenant verification was not performed.

These limitations keep the provider/security gate PARTIAL and do not authorize deployment.
