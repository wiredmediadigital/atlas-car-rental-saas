/**
 * The vehicle editor's read and write, driven against a real database.
 *
 * RD-UAT-005. Both defects owner UAT found live in a JOIN rather than in a
 * function: one between `public.vehicle_fleet` and the form that initializes
 * from it, the other between the payload `toRow` builds and the trigger that
 * reads it. A test that builds its vehicle as an object literal and calls the
 * three mapping functions in order cannot see either, because it supplies the
 * row itself and never sends the payload anywhere.
 *
 * So these two helpers do what the product does and nothing else: read the
 * row out of the view as a signed-in member, exactly as `fetchVehicle` does,
 * and issue an UPDATE naming exactly the columns the payload names, which is
 * what PostgREST does with the object `updateVehicle` hands it.
 *
 * Shared by `vehicle-edit-persistence.test.ts` and
 * `vehicle-deposit-hierarchy.test.ts` so that both are exercising one
 * description of the edit path rather than two that can drift apart.
 */
import { toRow } from '@/features/vehicles/api'
import { vehicleToFormInput } from '@/features/vehicles/components/VehicleForm'
import { buildVehicleSchema, type VehicleFormInput } from '@/features/vehicles/schemas'

import type { TestDatabase } from './harness'

/**
 * Opens the editor on a vehicle, as `fetchVehicle` does.
 *
 * `select *` from `public.vehicle_fleet`, as `authenticated`, filtered by the
 * reader's own policies. If the view stops returning a column the form needs,
 * the form is handed `undefined` here for the same reason it was in staging,
 * and whatever is asserted next fails.
 */
export async function openVehicleEditor(
  db: TestDatabase,
  userId: string,
  vehicleId: string,
): Promise<VehicleFormInput> {
  const rows = await db.asUser(userId, (session) =>
    session.sql<Record<string, unknown>>(
      `select * from public.vehicle_fleet where vehicle_id = $1`,
      [vehicleId],
    ),
  )
  const fleet = rows[0]
  if (!fleet) throw new Error('The fleet read model returned no row for this vehicle.')
  return vehicleToFormInput(fleet as unknown as Parameters<typeof vehicleToFormInput>[0])
}

/**
 * Saves the editor, as `updateVehicle` does.
 *
 * supabase-js turns the payload object into an UPDATE whose SET list names
 * exactly the keys that object HAS. A key that is absent is not in the
 * statement; a key present with a null value sets the column to null. The
 * difference between those two is the whole of RD-UAT-005-02, so this
 * reproduces it rather than flattening it.
 */
export async function saveVehicleEditor(
  db: TestDatabase,
  userId: string,
  vehicleId: string,
  formInput: VehicleFormInput,
  currency: string,
): Promise<void> {
  /*
   * Through `unknown`, because `VehicleWritePayload` has no index signature
   * and TypeScript is right to say so. The cast is deliberate: what is being
   * tested here is precisely that the payload's KEYS are what reaches the
   * UPDATE, so it has to be read as a bag of columns rather than as its type.
   */
  const payload = toRow(buildVehicleSchema(currency).parse(formInput)) as unknown as Record<
    string,
    unknown
  >
  const columns = Object.keys(payload)
  const assignments = columns.map((name, i) => `"${name}" = $${i + 2}`).join(', ')
  const values = columns.map((name) => {
    const value = payload[name]
    // `vehicle_equipment` is an array column; PostgreSQL wants its own literal
    // for one, not JSON. Empty is `{}` and means "nothing recorded", which is
    // a value rather than an absence.
    return Array.isArray(value)
      ? `{${value.map((entry) => `"${String(entry).replace(/"/g, '\\"')}"`).join(',')}}`
      : value
  })
  await db.asUser(userId, (session) =>
    session.sql(`update public.vehicles set ${assignments} where id = $1`, [vehicleId, ...values]),
  )
}
