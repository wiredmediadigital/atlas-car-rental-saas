import { beforeEach, describe, expect, it, vi } from 'vitest'

const { getSupabaseClient } = vi.hoisted(() => ({ getSupabaseClient: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ getSupabaseClient }))

import { AppError } from '@/lib/supabase/errors'

import { updateCustomer } from './api'
import { customerSchema, emptyCustomerForm } from './schemas'

/**
 * Every refusal from `customer-phone-identity` used to reach the screen as the
 * same sentence: "Check the phone country and number, then try again."
 *
 * A manager whose agency is billing restricted, a user who had not completed
 * the second factor, and someone whose colleague had saved the same customer a
 * moment earlier were all told to look at a telephone number -- on a form where
 * they may have been editing an address. That is the defect UAT-002 raised
 * about constraint errors, in a different place: being told that something is
 * wrong and not what.
 *
 * The Edge Function already answers with a specific sentence and a status.
 * These pin that the client carries both through instead of discarding them.
 */
const VALUES = customerSchema.parse({
  ...emptyCustomerForm(),
  firstName: 'Amina',
  lastName: 'Benali',
})

function invocationFailing(status: number, body: unknown) {
  const error = Object.assign(new Error('Edge Function returned a non-2xx status code'), {
    name: 'FunctionsHttpError',
    context: new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  })
  getSupabaseClient.mockReturnValue({
    functions: { invoke: vi.fn().mockResolvedValue({ data: null, error }) },
  })
}

async function refusal(): Promise<AppError> {
  try {
    await updateCustomer('org-1', 'cust-1', VALUES)
  } catch (error) {
    return error as AppError
  }
  throw new Error('the call was expected to be refused')
}

describe('a refusal from the customer identity function', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('carries a permission refusal through as a permission error', async () => {
    invocationFailing(403, { error: 'You are not authorized to change customers in this agency.' })
    const error = await refusal()

    expect(error).toBeInstanceOf(AppError)
    expect(error.kind).toBe('permission')
    expect(error.message).toBe('You are not authorized to change customers in this agency.')
    // A permission refusal is about the request, not about what was typed, so
    // it must not be pinned to the telephone box.
    expect(error.field).toBeUndefined()
  })

  it('carries a concurrent edit through as a conflict, not a phone problem', async () => {
    invocationFailing(409, { error: 'Customer details changed. Refresh and review again.' })
    const error = await refusal()

    expect(error.kind).toBe('conflict')
    expect(error.message).toBe('Customer details changed. Refresh and review again.')
    expect(error.message).not.toMatch(/phone/i)
  })

  it('marks a validation refusal on the telephone box', async () => {
    invocationFailing(400, { error: 'Check the customer details and try again.' })
    const error = await refusal()

    expect(error.kind).toBe('validation')
    expect(error.field).toBe('phone')
  })

  it('falls back to a generic sentence when the body cannot be read', async () => {
    const error = Object.assign(new Error('boom'), {
      name: 'FunctionsHttpError',
      context: new Response('not json at all', { status: 500 }),
    })
    getSupabaseClient.mockReturnValue({
      functions: { invoke: vi.fn().mockResolvedValue({ data: null, error }) },
    })
    const failure = await refusal()

    expect(failure.kind).toBe('unknown')
    expect(failure.message).toBe('The customer could not be saved. Please try again.')
  })

  it('names the connection when the function could not be reached at all', async () => {
    getSupabaseClient.mockReturnValue({
      functions: {
        invoke: vi.fn().mockResolvedValue({ data: null, error: new TypeError('Failed to fetch') }),
      },
    })
    const error = await refusal()

    expect(error.kind).toBe('network')
    expect(error.message).toMatch(/connection/i)
  })
})
