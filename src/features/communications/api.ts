import { getSupabaseClient } from '@/lib/supabase/client'
import { toAppError } from '@/lib/supabase/errors'
import type { CustomerMessageLogEntry } from '@/types/database'

/**
 * What the agency has said to its customers, and what became of it.
 *
 * READING ONLY, plus one preference. The queue is written by database
 * triggers and drained by a scheduled Edge Function; nothing in the browser
 * may queue a message, and the grants say so rather than the interface merely
 * declining to. A member who could enqueue by hand could send a customer an
 * invoice notice for an invoice that was never issued.
 *
 * The log is a view over the queue, so a message that is still waiting and a
 * message that was sent last March are the same row read at different times.
 * That is deliberate: two records of the same fact eventually disagree, and
 * then nobody can say what was sent.
 */

export type { CustomerMessageLogEntry } from '@/types/database'

export async function fetchRentalMessages(rentalId: string): Promise<CustomerMessageLogEntry[]> {
  const { data, error } = await getSupabaseClient()
    .from('customer_message_log')
    .select('*')
    .eq('rental_id', rentalId)
    .order('created_at', { ascending: false })
    .limit(50)

  if (error) throw toAppError(error)
  return data ?? []
}

export async function fetchCustomerMessages(
  customerId: string,
): Promise<CustomerMessageLogEntry[]> {
  const { data, error } = await getSupabaseClient()
    .from('customer_message_log')
    .select('*')
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false })
    .limit(50)

  if (error) throw toAppError(error)
  return data ?? []
}

/**
 * Whether this customer has asked not to be reminded.
 *
 * Read from `customers` rather than from `customer_directory`, which does not
 * carry it: a preference is not part of the directory's job, and widening a
 * read model to save one query is how read models become everything.
 */
export async function fetchReminderPreference(customerId: string): Promise<string | null> {
  const { data, error } = await getSupabaseClient()
    .from('customers')
    .select('reminders_opted_out_at')
    .eq('id', customerId)
    .maybeSingle()

  if (error) throw toAppError(error)
  return data?.reminders_opted_out_at ?? null
}

/**
 * Switching a customer's reminders off, or back on.
 *
 * An ordinary column write under the customer's own row level security, not
 * an RPC, because it is an ordinary fact about the customer and the
 * permission that governs editing a customer is the right one to govern it.
 *
 * It reaches reminders only. The database decides which kinds those are —
 * `app.customer_message_is_reminder` — so an invoice or a receipt cannot be
 * silenced by anybody, here or anywhere else.
 */
export async function setReminderPreference(
  customerId: string,
  optedOut: boolean,
): Promise<string | null> {
  const { data, error } = await getSupabaseClient()
    .from('customers')
    .update({ reminders_opted_out_at: optedOut ? new Date().toISOString() : null })
    .eq('id', customerId)
    .select('reminders_opted_out_at')
    .single()

  if (error) throw toAppError(error)
  return data?.reminders_opted_out_at ?? null
}
