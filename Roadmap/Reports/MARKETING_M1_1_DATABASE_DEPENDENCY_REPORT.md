# M1.1 marketing database dependency report

## Initial dependency

`src/App.tsx` previously rejected all routes before the router mounted when Supabase configuration was invalid. `AppProviders` always mounted `AuthProvider`, and `AuthProvider` obtains the Supabase client. Marketing pricing uses the public pricing function and already resolves configuration, network, function, and malformed-payload failures to no pricing.

## Safe correction

`isPublicMarketingPath()` now allowlists the homepage, directories, local previews, public country route shape, help/legal/booking routes. When configuration is invalid but the path is allowlisted, `PublicMarketingProviders` mounts only a retry-free QueryClient and a static unauthenticated `AuthContext`. The existing `AppProviders` and Supabase-backed authentication path remain for configured routes and all non-public paths.

## Failure scenarios

| Scenario | Result |
|---|---|
| Missing Supabase configuration on `/` | Marketing homepage renders through the public provider. |
| Missing configuration on `/sign-up` | Existing configuration-required screen remains. |
| Missing configuration on protected application paths | Existing configuration-required screen remains. |
| Valid configuration with pricing/network failure | Pricing helper returns no pricing; page remains usable without fabricated prices. |
| Supabase authentication failure | Existing AuthProvider path remains unchanged and protected behavior is not bypassed. |
| Direct local marketing navigation | Vite fallback serves the app; development route allowlist and router handle local previews. |
| Marketing CTA to authentication | Existing `/sign-in` and `/sign-up` destinations are retained. |

No credentials, environment files, customer information, database schema, RLS policy, production environment, or hosted service was changed.
