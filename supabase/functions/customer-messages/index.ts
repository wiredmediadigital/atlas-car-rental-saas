/**
 * The customer-message sender.
 *
 * Drains `public.customer_messages`: claims what is due, renders it, hands it
 * to the shared transport and records the outcome. It composes nothing and
 * decides nothing about wording — that is `_shared/customer-messages.ts`,
 * where it is tested without sending anything.
 *
 * AUTHORIZATION. `verify_jwt` is off (this project's keys are not JWTs), so
 * the caller is established here and there is exactly ONE kind: the
 * scheduler, whose bearer must equal `CUSTOMER_MESSAGE_RUNNER_SECRET`,
 * compared in constant time. A short or unset secret never matches, so a
 * project that has not configured one cannot be driven by anybody.
 *
 * There is deliberately no user path. A signed-in member calling this would
 * decide, by the timing of their click, which customers heard from the agency
 * and when — and `app.customer_messages_claim` is granted to `service_role`
 * alone for the same reason.
 *
 * RECIPIENT SAFETY. Every address goes through `resolveRecipient`, which
 * refuses by default. A project that has not set `CUSTOMER_EMAIL_MODE=live`
 * writes only to the addresses named in `CUSTOMER_EMAIL_ALLOWLIST`, and a
 * held message is recorded as held rather than dropped. This is the guard the
 * work package asks for, built the way round that fails safe: a staging
 * project draining a queue full of real customers' addresses needs somebody
 * to have switched protection ON, which is the configuration that will be
 * wrong on the day it matters.
 *
 * NOTHING HERE LOGS AN ADDRESS, A BODY OR A KEY.
 */

import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'

import {
  renderCustomerMessage,
  resolveRecipient,
  type CustomerMessageKind,
  type QueuedMessage,
} from '../_shared/customer-messages.ts'
import { deliverMessage } from '../_shared/team-email.ts'

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Referrer-Policy': 'no-referrer',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

/** Constant time, and never true for a secret that is missing or trivial. */
function secretMatches(given: string, expected: string | undefined): boolean {
  if (!expected || expected.length < 24) return false
  if (given.length !== expected.length) return false
  let diff = 0
  for (let index = 0; index < given.length; index += 1) {
    diff |= given.charCodeAt(index) ^ expected.charCodeAt(index)
  }
  return diff === 0
}

interface ClaimedRow {
  id: string
  organization_id: string
  kind: CustomerMessageKind
  to_email: string
  to_name: string
  context: Record<string, unknown> | null
}

async function agencyFor(
  admin: SupabaseClient,
  cache: Map<string, { name: string; timeZone: string }>,
  organizationId: string,
): Promise<{ name: string; timeZone: string }> {
  const held = cache.get(organizationId)
  if (held) return held

  const { data } = await admin
    .from('organizations')
    .select('name, time_zone')
    .eq('id', organizationId)
    .maybeSingle()

  const resolved = {
    name: (data?.name as string | undefined) ?? 'Your agency',
    timeZone: (data?.time_zone as string | undefined) ?? 'UTC',
  }
  cache.set(organizationId, resolved)
  return resolved
}

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)

  const bearer = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  if (bearer === '') return json({ error: 'Unauthorized.' }, 401)
  if (!secretMatches(bearer, Deno.env.get('CUSTOMER_MESSAGE_RUNNER_SECRET'))) {
    return json({ error: 'Unauthorized.' }, 401)
  }

  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !serviceKey) return json({ error: 'The function is not configured.' }, 500)

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } })

  // Queue what the clock has made due before draining, so one scheduled call
  // does the whole job and a missed run catches up rather than skipping.
  const { error: reminderError } = await admin.rpc('enqueue_due_customer_reminders', {
    p_organization_id: null,
  })
  if (reminderError) {
    return json({ error: 'The reminders could not be queued.' }, 500)
  }

  const { data: claimed, error: claimError } = await admin.rpc('customer_messages_claim', {
    p_limit: 50,
  })
  if (claimError) return json({ error: 'The queue could not be read.' }, 500)

  const rows = (claimed ?? []) as ClaimedRow[]
  const policy = {
    mode: Deno.env.get('CUSTOMER_EMAIL_MODE'),
    allowlist: Deno.env.get('CUSTOMER_EMAIL_ALLOWLIST'),
  }
  const transport = {
    provider: Deno.env.get('TEAM_EMAIL_PROVIDER'),
    apiKey: Deno.env.get('TEAM_EMAIL_API_KEY'),
    from: Deno.env.get('TEAM_EMAIL_FROM'),
  }

  const agencies = new Map<string, { name: string; timeZone: string }>()
  let sent = 0
  let held = 0
  let failed = 0

  for (const row of rows) {
    const decision = resolveRecipient(row.to_email, policy)
    if (!decision.send) {
      held += 1
      await admin.rpc('customer_message_record_outcome', {
        p_message_id: row.id,
        p_sent: false,
        p_detail: decision.detail,
      })
      continue
    }

    const agency = await agencyFor(admin, agencies, row.organization_id)
    const queued: QueuedMessage = {
      id: row.id,
      kind: row.kind,
      toEmail: row.to_email,
      toName: row.to_name,
      organizationName: agency.name,
      timeZone: agency.timeZone,
      context: row.context ?? {},
    }

    const outcome = await deliverMessage(renderCustomerMessage(queued), transport)
    const accepted = outcome.state === 'accepted_by_provider'
    if (accepted) sent += 1
    else failed += 1

    await admin.rpc('customer_message_record_outcome', {
      p_message_id: row.id,
      p_sent: accepted,
      p_detail: outcome.detail,
    })
  }

  return json({ claimed: rows.length, sent, held, failed })
})
