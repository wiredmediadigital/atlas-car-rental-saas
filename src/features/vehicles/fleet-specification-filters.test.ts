import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Narrowing the fleet by what a vehicle IS.
 *
 * These assert the FILTER THAT REACHES THE DATABASE, which is the part that
 * can be wrong without anybody noticing. The list, the count and the CSV export
 * all run through `fetchVehicles`, so a filter that quietly turned into a
 * client-side slice would show one number on screen, a different one in the
 * export, and neither would be the agency's fleet.
 *
 * Two of the shapes here are decisions rather than mechanics:
 *
 *   - seats and doors are FLOORS (`gte`). Somebody is being asked for a car
 *     six people fit in, not for a car with exactly six seats, and an exact
 *     filter would hide the seven-seater parked outside.
 *   - equipment is `contains`, never `overlaps`. A request for air
 *     conditioning AND a reversing camera means both; answering with cars that
 *     have either is worse than having no filter.
 */

type Call = { method: string; args: unknown[] }

const calls: Call[] = []

/**
 * A PostgREST builder double: every method records itself and returns `this`,
 * and the terminal `range` resolves. Recording the chain is the point -- the
 * real client would send these as query parameters, and what is under test is
 * which parameters get sent.
 */
function builder() {
  const self: Record<string, unknown> = {}
  for (const method of ['select', 'eq', 'gte', 'in', 'is', 'or', 'contains', 'order']) {
    self[method] = (...args: unknown[]) => {
      calls.push({ method, args })
      return self
    }
  }
  self.range = (...args: unknown[]) => {
    calls.push({ method: 'range', args })
    return Promise.resolve({ data: [], error: null, count: 0 })
  }
  return self
}

vi.mock('@/lib/supabase/client', () => ({
  getSupabaseClient: () => ({
    from: (table: string) => {
      calls.push({ method: 'from', args: [table] })
      return builder()
    },
  }),
}))

const { fetchVehicles } = await import('./api')

const ORGANIZATION = '11111111-1111-4111-8111-111111111111'

function argsFor(method: string): unknown[][] {
  return calls.filter((call) => call.method === method).map((call) => call.args)
}

beforeEach(() => {
  calls.length = 0
})

describe('filtering the fleet by specification', () => {
  it('reads from the fleet view, which is where the new columns live', async () => {
    await fetchVehicles({ organizationId: ORGANIZATION })
    expect(argsFor('from')[0]).toEqual(['vehicle_fleet'])
  })

  it('asks the database for an exact body type', async () => {
    await fetchVehicles({ organizationId: ORGANIZATION, bodyType: 'estate' })
    expect(argsFor('eq')).toContainEqual(['body_type', 'estate'])
  })

  it('asks the database for an exact drivetrain', async () => {
    await fetchVehicles({ organizationId: ORGANIZATION, drivetrain: '4wd' })
    expect(argsFor('eq')).toContainEqual(['drivetrain', '4wd'])
  })

  it('treats a seat count as a floor, not as an exact match', async () => {
    await fetchVehicles({ organizationId: ORGANIZATION, minSeats: 7 })

    // An `eq` here would hide the nine-seater from somebody asking for seven.
    expect(argsFor('gte')).toContainEqual(['seats', 7])
    expect(argsFor('eq')).not.toContainEqual(['seats', 7])
  })

  it('treats a door count as a floor too', async () => {
    await fetchVehicles({ organizationId: ORGANIZATION, minDoors: 4 })
    expect(argsFor('gte')).toContainEqual(['doors', 4])
  })

  it('asks for every feature, not any of them', async () => {
    await fetchVehicles({
      organizationId: ORGANIZATION,
      equipment: ['air_conditioning', 'reversing_camera'],
    })

    expect(argsFor('contains')).toContainEqual([
      'vehicle_equipment',
      ['air_conditioning', 'reversing_camera'],
    ])
  })

  it('sends nothing at all when nothing was asked for', async () => {
    await fetchVehicles({ organizationId: ORGANIZATION })

    const eq = argsFor('eq').map(([column]) => column)
    // The organization filter is the only `eq` an unfiltered read sends.
    expect(eq).toEqual(['organization_id'])
    expect(argsFor('gte')).toEqual([])
    expect(argsFor('contains')).toEqual([])
  })

  it('sends nothing for an empty equipment selection', async () => {
    await fetchVehicles({ organizationId: ORGANIZATION, equipment: [] })
    expect(argsFor('contains')).toEqual([])
  })

  it('combines the specification filters with the ones that were already there', async () => {
    await fetchVehicles({
      organizationId: ORGANIZATION,
      statuses: ['available'],
      makes: ['Renault'],
      bodyType: 'van',
      minSeats: 7,
      equipment: ['bluetooth'],
    })

    // The availability, maintenance, compliance and status filters are
    // untouched by this work and have to keep going out alongside.
    expect(argsFor('in')).toContainEqual(['effective_status', ['available']])
    expect(argsFor('in')).toContainEqual(['make', ['Renault']])
    expect(argsFor('eq')).toContainEqual(['body_type', 'van'])
    expect(argsFor('gte')).toContainEqual(['seats', 7])
    expect(argsFor('contains')).toContainEqual(['vehicle_equipment', ['bluetooth']])
  })

  it('still scopes every read to one agency', async () => {
    /*
     * Not the tenancy boundary -- `vehicle_fleet` is SECURITY INVOKER and RLS
     * is -- but a narrowing condition that must not be lost when filters are
     * added above it.
     */
    await fetchVehicles({ organizationId: ORGANIZATION, bodyType: 'suv' })
    expect(argsFor('eq')).toContainEqual(['organization_id', ORGANIZATION])
  })
})
