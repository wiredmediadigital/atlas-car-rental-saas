const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
}

/**
 * Temporary release-window barrier for public booking.
 * It intentionally has no database, network, or environment dependencies.
 */
export function createMaintenanceResponse(request: Request): Response {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS })
  }

  return new Response(
    JSON.stringify({ error: 'Public booking is temporarily unavailable. Please try again later.' }),
    {
      status: 503,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
        'Retry-After': '3600',
        'Cache-Control': 'no-store',
      },
    },
  )
}
