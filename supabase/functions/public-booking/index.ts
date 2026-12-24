import { createMaintenanceResponse } from '../_shared/public-booking-maintenance-gate.ts'

// Release-only pause used to prevent public requests reaching the old RPC
// contract while the Wave 2 schema and frontend are being coordinated.
Deno.serve((request: Request): Response => createMaintenanceResponse(request))
