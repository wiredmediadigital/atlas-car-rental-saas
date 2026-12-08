# M1.2 Provider Isolation Report

## Result

**LOCAL PASS — public marketing is isolated from missing Supabase configuration; protected routes remain configuration-gated.**

The application now chooses the provider boundary before rendering: public marketing uses the static unauthenticated provider, while configured application routes retain the existing authenticated provider stack. The router re-evaluates the configuration gate after navigation, so moving from the unconfigured homepage to registration does not leave a protected page mounted under the public provider.

Validated locally:

- Homepage renders without Supabase configuration.
- Protected registration navigation re-enters the configuration-required state.
- Public country/solution routes remain explicitly controlled by the public-marketing path policy.
- No database, billing, authentication implementation, or tenant-isolation code was changed.

The backend-dependent browser flow was not run against staging or production. Those remain separate release gates.
