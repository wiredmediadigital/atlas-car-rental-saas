import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import {
  isSupportedCountry,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'npm:libphonenumber-js@1.13.19'
import { readAalClaim } from '../_shared/mfa-reset-request.ts'
import { normalizePhoneIdentity } from '../_shared/customer-phone-identity.ts'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

type JsonRecord = Record<string, unknown>

function response(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

function record(value: unknown): JsonRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as JsonRecord)
    : null
}

function normalizedPhone(
  row: JsonRecord,
  previous?: { phone: string | null; phone_country_code: string | null; phone_e164: string | null },
): { phone_country_code: string | null; phone_e164: string | null } | null {
  const rawPhone = typeof row.phone === 'string' ? row.phone.trim() : ''
  const selected =
    typeof row.phone_country_code === 'string' ? row.phone_country_code.trim().toUpperCase() : ''

  if (rawPhone === '') return { phone_country_code: null, phone_e164: null }
  if (selected === '') {
    if (previous?.phone_e164 && previous.phone === rawPhone) {
      return {
        phone_country_code: previous.phone_country_code,
        phone_e164: previous.phone_e164,
      }
    }
    if (previous?.phone_e164 && previous.phone !== rawPhone) return null
    // Legacy records remain editable without inventing a country or E.164.
    return { phone_country_code: null, phone_e164: null }
  }
  if (!isSupportedCountry(selected)) return null

  const identity = normalizePhoneIdentity(rawPhone, selected, (raw, country) => {
    const parsed = parsePhoneNumberFromString(raw, country as CountryCode)
    return parsed === undefined
      ? null
      : { isValid: parsed.isValid(), country: parsed.country, number: parsed.number }
  })
  return identity === null
    ? null
    : { phone_country_code: identity.phoneCountryCode, phone_e164: identity.phoneE164 }
}

function authorizedClient(url: string, anonKey: string, authorization: string): SupabaseClient {
  return createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

function serviceClient(url: string, serviceKey: string): SupabaseClient {
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })
  if (request.method !== 'POST') return response(405, { error: 'Method not allowed.' })

  const authorization = request.headers.get('Authorization') ?? ''
  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (!authorization.startsWith('Bearer ') || !url || !anonKey || !serviceKey) {
    return response(401, { error: 'Sign in to save customer details.' })
  }

  const asUser = authorizedClient(url, anonKey, authorization)
  const { data: auth, error: authError } = await asUser.auth.getUser()
  if (authError || !auth.user) return response(401, { error: 'Sign in to save customer details.' })
  let actorAal2 = false
  try {
    actorAal2 = readAalClaim(authorization) === 'aal2'
  } catch {
    actorAal2 = false
  }
  if (!actorAal2)
    return response(403, { error: 'Verify your second factor before saving customer details.' })

  let body: JsonRecord | null
  try {
    body = record(await request.json())
  } catch {
    body = null
  }
  if (body === null) return response(400, { error: 'Check the customer details and try again.' })

  const operation = body.operation
  const organizationId = typeof body.organizationId === 'string' ? body.organizationId : ''
  const customerId = typeof body.customerId === 'string' ? body.customerId : ''
  const customer = record(body.customer)
  if (!organizationId || customer === null || (operation !== 'create' && operation !== 'update')) {
    return response(400, { error: 'Check the customer details and try again.' })
  }
  if (operation === 'update' && !customerId) {
    return response(400, { error: 'Check the customer details and try again.' })
  }

  // Verify the active tenant role under the caller's JWT before the service
  // client reads any customer row. The database RPC repeats this authorization
  // before writing, so this is a disclosure guard rather than the sole gate.
  const { data: membership, error: membershipError } = await asUser
    .from('organization_members')
    .select('role,status')
    .eq('organization_id', organizationId)
    .eq('user_id', auth.user.id)
    .eq('status', 'active')
    .maybeSingle()
  const allowedRoles = new Set(['owner', 'admin', 'manager', 'staff'])
  if (membershipError || !membership || !allowedRoles.has(membership.role)) {
    return response(403, { error: 'You are not authorized to change customers in this agency.' })
  }

  const service = serviceClient(url, serviceKey)
  let previous:
    | { phone: string | null; phone_country_code: string | null; phone_e164: string | null }
    | undefined
  if (operation === 'update') {
    const { data, error } = await service
      .from('customers')
      .select('phone,phone_country_code,phone_e164')
      .eq('organization_id', organizationId)
      .eq('id', customerId)
      .maybeSingle()
    if (error || !data) return response(404, { error: 'The customer could not be found.' })
    previous = data
  }

  const identity = normalizedPhone(customer, previous)
  if (identity === null) {
    return response(400, {
      error: 'Choose the phone country and enter a valid number for that country.',
    })
  }
  const safeCustomer = { ...customer, ...identity }
  const rpc =
    operation === 'create'
      ? await service.rpc('customer_create_with_phone_identity', {
          p_actor_user_id: auth.user.id,
          p_actor_aal2: actorAal2,
          p_organization_id: organizationId,
          p_customer: safeCustomer,
          p_decisions: Array.isArray(body.identityDecisions) ? body.identityDecisions : [],
        })
      : await service.rpc('customer_update_with_phone_identity', {
          p_actor_user_id: auth.user.id,
          p_actor_aal2: actorAal2,
          p_organization_id: organizationId,
          p_customer_id: customerId,
          p_customer: safeCustomer,
        })

  if (rpc.error || !rpc.data) {
    const code = rpc.error?.code
    const status = code === '42501' ? 403 : code === '22023' ? 400 : code === '40001' ? 409 : 500
    return response(status, {
      error:
        status === 403
          ? 'You are not authorized to change customers in this agency.'
          : status === 400
            ? 'Check the customer details and try again.'
            : status === 409
              ? 'Customer details changed. Refresh and review again.'
              : 'The customer could not be saved. Please try again.',
    })
  }
  return response(200, { customer: rpc.data })
})
