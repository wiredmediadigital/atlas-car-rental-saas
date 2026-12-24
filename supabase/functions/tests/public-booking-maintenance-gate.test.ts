import { describe, expect, it } from 'vitest'
import { createMaintenanceResponse } from '../_shared/public-booking-maintenance-gate.ts'

describe('public booking release maintenance gate', () => {
  it('returns a retryable maintenance response for non-preflight requests', async () => {
    const response = createMaintenanceResponse(
      new Request('https://edge.test/public-booking', { method: 'POST' }),
    )
    expect(response.status).toBe(503)
    expect(response.headers.get('retry-after')).toBe('3600')
    expect(response.headers.get('content-type')).toContain('application/json')
    await expect(response.json()).resolves.toEqual({
      error: 'Public booking is temporarily unavailable. Please try again later.',
    })
  })

  it('answers CORS preflight without accessing a database or external service', () => {
    const response = createMaintenanceResponse(
      new Request('https://edge.test/public-booking', { method: 'OPTIONS' }),
    )
    expect(response.status).toBe(204)
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
  })
})
