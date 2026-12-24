# DO NOT PROMOTE THIS BRANCH

This branch is **not** a release of the application. It exists to deploy **one Edge Function**.

`supabase/functions/public-booking/index.ts` on this branch is a **five-line stub** that answers
every request with **HTTP 503** and `Retry-After: 3600`. The real 322-line implementation is on the
application successor and **only** there.

## What goes wrong if this branch is promoted

`staging` would serve a frontend built from a tree whose public booking function is a permanent
maintenance page. Because this branch is a **descendant** of the application successor, a
fast-forward from `staging` succeeds — git will not stop you. **Public booking would stay at 503
until someone noticed and shipped a restoring commit.**

## The correct use

| Step                                                             | Branch                                     |
| ---------------------------------------------------------------- | ------------------------------------------ |
| Deploy the maintenance gate, as an Edge Function only            | **this branch**                            |
| Apply migrations                                                 | application successor                      |
| Deploy `customer-phone-identity`, then the real `public-booking` | application successor                      |
| Promote the frontend                                             | **application successor — never this one** |

Deploying the real `public-booking` from the application successor is what removes the gate. There
is no runtime switch: the gate replaces the entrypoint wholesale, so the only way off it is
deploying the real function over it.

## Also true before any database change

Never deploy the Wave 2 eleven-argument `public-booking` against the Wave 1 database. Until the
migrations are applied the database still has the nine-argument RPC, and the Wave 2 function would
fail on every submission. Recovery before mutation uses the **Wave 1** function, archived at
`8fcc1aca481f5c697229f3020550224a174f1434`.

A booking page answering 503 is never a reason to move a tenant boundary or expose a schema. `app`
stays private regardless.
