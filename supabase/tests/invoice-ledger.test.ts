// @vitest-environment node
/**
 * The financial document list, and the agency's figures.
 *
 * `public.invoice_ledger` is a projection, not a second set of books, and the
 * thing most likely to go wrong with a projection is that it quietly stops
 * agreeing with the function it was lifted from. The first test here holds it
 * to `rental_invoice_detail` directly; the rest cover the shapes that function
 * never had to think about, because it only ever looked at one document.
 *
 * The attribution rule is the substance. A payment names a booking, never a
 * document. Where a booking has one invoice to collect, the payment can only
 * be for that one -- which is what `rental_invoice_detail` has always assumed,
 * and what the owner has accepted on screen. Where it has two, the payment is
 * evidence about neither, and only allocations count. A reissued invoice does
 * not make two: the predecessor is credited in full and is not being collected.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let organizationId: string

function asOwner<T>(run: (s: TestDatabase) => Promise<T>): Promise<T> {
  return db.asUser(ownerId, run)
}

beforeAll(async () => {
  db = await TestDatabase.create()
  const owner = await signUp(db, {
    email: 'invoice-ledger@example.test',
    fullName: 'Ledger Owner',
    organizationName: 'Invoice Ledger Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!
}, 240_000)

afterAll(async () => {
  await db?.close()
})

let seed = 0

interface Booking {
  readonly customerId: string
  readonly rentalId: string
}

async function booking(totalMinor: number, currency = 'USD'): Promise<Booking> {
  seed += 1
  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor, pricing_model)
     values ($1,'Mazda','3',$2,$3,0,5000,'daily') returning id`,
    [organizationId, `LEDGER-${seed}`, currency],
  )
  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Ledger',$2) returning id`,
    [organizationId, `Case ${seed}`],
  )
  const [rental] = await db.sql<{ id: string }>(
    `insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
       currency, status, daily_rate_minor, billable_days, tax_rate_bps, deposit_minor,
       pricing_model, total_minor)
     values ($1,$2,$3, now(), now() + interval '3 days',$4,'reserved',5000,3,0,0,'daily',$5)
     returning id`,
    [organizationId, vehicle!.id, customer!.id, currency, totalMinor],
  )
  return { customerId: customer!.id, rentalId: rental!.id }
}

async function document(
  rentalId: string,
  values: {
    kind?: 'invoice' | 'credit_note'
    status?: 'draft' | 'issued' | 'void'
    number: string | null
    version: number
    totalMinor: number
    credits?: string | null
    currency?: string
  },
): Promise<string> {
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rental_invoices (organization_id, rental_id, kind, status,
       document_number, credits_invoice_id, version, currency, subtotal_minor, total_minor,
       issued_at, voided_at, void_reason, snapshot)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10,$11,$12,case when $6::uuid is null then '{}'::jsonb else jsonb_build_object('reason','Synthetic correction') end)
     returning id`,
    [
      organizationId,
      rentalId,
      values.kind ?? 'invoice',
      values.status ?? 'issued',
      values.number,
      values.credits ?? null,
      values.version,
      values.currency ?? 'USD',
      values.totalMinor,
      (values.status ?? 'issued') === 'draft' ? null : new Date().toISOString(),
      (values.status ?? 'issued') === 'void' ? new Date().toISOString() : null,
      (values.status ?? 'issued') === 'void' ? 'raised in error' : null,
    ],
  )
  return row!.id
}

async function receive(bookingRef: Booking, amountMinor: number, currency = 'USD'): Promise<void> {
  await db.sql(
    `insert into public.payments (organization_id, customer_id, rental_id, direction, purpose,
       method, amount_minor, currency, paid_at, notes)
     values ($1,$2,$3,'inbound','rental_charge','card',$4,$5, now(), 'Paid at the desk')`,
    [organizationId, bookingRef.customerId, bookingRef.rentalId, amountMinor, currency],
  )
}

interface LedgerRow {
  settlement_basis: string
  settled_minor: number
  outstanding_minor: number
  rental_paid_minor: number
  allocated_minor: number
  credited_minor: number
  credit_status: string
  settlement: string
  customer_name: string | null
  rental_reference: string | null
}

async function ledger(invoiceId: string): Promise<LedgerRow> {
  const [row] = await asOwner((s) =>
    s.sql<LedgerRow>(`select * from public.invoice_ledger where id = $1`, [invoiceId]),
  )
  return row!
}

describe('one issued invoice on a booking', () => {
  it('gives the same two figures as rental_invoice_detail', async () => {
    const b = await booking(17_400)
    const invoice = await document(b.rentalId, {
      number: 'INV-ONE',
      version: 1,
      totalMinor: 17_400,
    })
    await receive(b, 5_000)

    const row = await ledger(invoice)
    const [detail] = await asOwner((s) =>
      s.sql<{ paid_minor: number; outstanding_minor: number; settlement: string }>(
        `select paid_minor, outstanding_minor, settlement
           from public.rental_invoice_detail($1)`,
        [invoice],
      ),
    )

    expect(row.settlement_basis).toBe('rental_payments')
    expect(Number(row.settled_minor)).toBe(Number(detail!.paid_minor))
    expect(Number(row.outstanding_minor)).toBe(Number(detail!.outstanding_minor))
    expect(row.settlement).toBe('part_paid')
    expect(row.credit_status).toBe('none')
  }, 120_000)

  it('carries the customer and the booking reference for the list to read', async () => {
    const b = await booking(10_000)
    const invoice = await document(b.rentalId, {
      number: 'INV-NAMES',
      version: 1,
      totalMinor: 10_000,
    })

    const row = await ledger(invoice)
    expect(row.customer_name).toMatch(/Ledger/)
    expect(row.rental_reference).toMatch(/^RNT-/)
  }, 120_000)

  it('reads paid once the booking has settled it', async () => {
    const b = await booking(10_000)
    const invoice = await document(b.rentalId, {
      number: 'INV-PAID',
      version: 1,
      totalMinor: 10_000,
    })
    await receive(b, 10_000)

    const row = await ledger(invoice)
    expect(row.settlement).toBe('paid')
    expect(Number(row.outstanding_minor)).toBe(0)
  }, 120_000)

  it('caps document settlement while preserving an overpayment at rental level', async () => {
    const b = await booking(10_000)
    const invoice = await document(b.rentalId, {
      number: 'INV-OVERPAID-REPLACEMENT',
      version: 2,
      totalMinor: 10_000,
    })
    await receive(b, 24_000)

    const row = await ledger(invoice)
    expect(Number(row.rental_paid_minor)).toBe(24_000)
    expect(Number(row.settled_minor)).toBe(10_000)
    expect(Number(row.outstanding_minor)).toBe(0)
    expect(row.settlement).toBe('paid')

    const [detail] = await asOwner((s) =>
      s.sql<{ paid_minor: number; outstanding_minor: number; settlement: string }>(
        `select paid_minor, outstanding_minor, settlement
           from public.rental_invoice_detail($1)`,
        [invoice],
      ),
    )
    expect(Number(detail!.paid_minor)).toBe(10_000)
    expect(Number(detail!.outstanding_minor)).toBe(0)
    expect(detail!.settlement).toBe('settled')

    const [financial] = await asOwner((s) =>
      s.sql<{ paid_minor: number; to_refund_minor: number }>(
        `select paid_minor, to_refund_minor
           from public.customer_financial_summary($1)
          where currency = 'USD'`,
        [b.customerId],
      ),
    )
    expect(Number(financial!.paid_minor)).toBe(24_000)
    expect(Number(financial!.to_refund_minor)).toBe(14_000)
  }, 120_000)
})

describe('a credited invoice', () => {
  it('stays readable, stops being collectible, and owes nothing', async () => {
    const b = await booking(27_000)
    const invoice = await document(b.rentalId, {
      number: 'INV-CREDITED',
      version: 1,
      totalMinor: 27_000,
    })
    await document(b.rentalId, {
      kind: 'credit_note',
      number: 'CRN-CREDITED',
      version: 2,
      totalMinor: 27_000,
      credits: invoice,
    })

    const row = await ledger(invoice)
    expect(row.credit_status).toBe('fully_credited')
    expect(row.settlement).toBe('not_collectible')
    expect(Number(row.outstanding_minor)).toBe(0)
  }, 120_000)

  it('reads partly credited when only some of it was given back', async () => {
    const b = await booking(27_000)
    const invoice = await document(b.rentalId, {
      number: 'INV-PART-CREDITED',
      version: 1,
      totalMinor: 27_000,
    })
    await document(b.rentalId, {
      kind: 'credit_note',
      number: 'CRN-PART',
      version: 2,
      totalMinor: 7_000,
      credits: invoice,
    })

    const row = await ledger(invoice)
    expect(row.credit_status).toBe('partly_credited')
    expect(Number(row.credited_minor)).toBe(7_000)
    expect(Number(row.outstanding_minor)).toBe(20_000)
    expect(row.settlement).toBe('unpaid')
  }, 120_000)

  it('gives a credit note no settlement of its own', async () => {
    const b = await booking(27_000)
    const invoice = await document(b.rentalId, {
      number: 'INV-FOR-CRN',
      version: 1,
      totalMinor: 27_000,
    })
    const credit = await document(b.rentalId, {
      kind: 'credit_note',
      number: 'CRN-OWN',
      version: 2,
      totalMinor: 27_000,
      credits: invoice,
    })

    const row = await ledger(credit)
    expect(row.credit_status).toBe('credit_note')
    expect(row.settlement).toBe('not_applicable')
    expect(Number(row.outstanding_minor)).toBe(0)
  }, 120_000)
})

describe('attribution, which is where the records stop supporting a guess', () => {
  it('carries a newly recorded standalone credit into a replacement invoice once', async () => {
    const b = await booking(95_400)
    const first = await document(b.rentalId, {
      number: 'INV-REISSUE-1',
      version: 1,
      totalMinor: 27_000,
    })
    await document(b.rentalId, {
      kind: 'credit_note',
      number: 'CRN-REISSUE',
      version: 2,
      totalMinor: 27_000,
      credits: first,
    })
    const replacement = await document(b.rentalId, {
      number: 'INV-REISSUE-2',
      version: 3,
      totalMinor: 95_400,
    })

    const [stored] = await db.sql<{ customer_credit_applied_minor: number }>(
      `select customer_credit_applied_minor from public.rental_invoices where id = $1`,
      [replacement],
    )
    expect(Number(stored!.customer_credit_applied_minor)).toBe(27_000)

    const credited = await ledger(first)
    expect(credited.settlement).toBe('not_collectible')
    expect(Number(credited.outstanding_minor)).toBe(0)
    const invoices = await db.sql<{ count: number }>(
      `select count(*)::int as count from public.rental_invoices
        where rental_id = $1 and kind = 'invoice' and status = 'issued'`,
      [b.rentalId],
    )
    expect(invoices[0]!.count).toBe(2)

    const replacementLedger = await db.sql<{ outstanding_minor: number }>(
      `select outstanding_minor from public.invoice_ledger where id = $1`,
      [replacement],
    )
    expect(Number(replacementLedger[0]!.outstanding_minor)).toBe(68_400)
  }, 120_000)

  it('stops attributing once two documents are really being collected', async () => {
    const b = await booking(26_400)
    const first = await document(b.rentalId, {
      number: 'INV-RIVAL-1',
      version: 1,
      totalMinor: 17_400,
    })
    const second = await document(b.rentalId, {
      number: 'INV-RIVAL-2',
      version: 2,
      totalMinor: 9_000,
    })
    await receive(b, 10_000)

    for (const id of [first, second]) {
      const row = await ledger(id)
      expect(row.settlement_basis).toBe('allocations')
      expect(Number(row.settled_minor)).toBe(0)
      expect(row.settlement).toBe('unpaid')
      // The booking's own figure is still carried; it is simply not claimed
      // for either document.
      expect(Number(row.rental_paid_minor)).toBe(10_000)
    }
  }, 120_000)

  it('gives a draft and a voided document no settlement at all', async () => {
    const b = await booking(10_000)
    // A draft has no number and no issue time; the table's own constraint
    // says so, which is why this one is written as the database stores it.
    const draft = await document(b.rentalId, {
      status: 'draft',
      number: null,
      version: 1,
      totalMinor: 10_000,
    })
    const voided = await document(b.rentalId, {
      status: 'void',
      number: 'INV-VOID',
      version: 2,
      totalMinor: 10_000,
    })
    await receive(b, 10_000)

    const source = await document(b.rentalId, {
      number: 'INV-SOURCE',
      version: 3,
      totalMinor: 10000,
    })
    await expect(
      db.sql(
        `insert into rental_invoices (organization_id,rental_id,kind,status,document_number,credits_invoice_id,version,currency,subtotal_minor,total_minor,issued_at,snapshot)
      values ($1,$2,'credit_note','issued','CN-TEST',$3,1,'USD',1000,1000,now(),jsonb_build_object('reason','Correction','credit_operation','allocate'))`,
        [organizationId, b.rentalId, source],
      ),
    ).rejects.toThrow(/does not match the posted correction/)
    await expect(
      db.sql("update rental_invoices set void_reason='changed' where id=$1", [voided]),
    ).rejects.toThrow(/immutable/)
    // Simulate a departed actor on a historical void without changing the agency owner.
    const [actor] = await db.sql<{ id: string }>(
      "insert into auth.users(email, raw_user_meta_data) values ('void-actor@example.test','{}') returning id",
    )
    const [historic] = await db.sql<{ id: string }>(
      `insert into rental_invoices(organization_id,rental_id,kind,status,document_number,version,currency,subtotal_minor,total_minor,issued_at,voided_at,voided_by,void_reason,snapshot)
      values ($1,$2,'invoice','void','INV-OLD-VOID',4,'USD',1000,1000,now(),now(),$3,'Historical','{}') returning id`,
      [organizationId, b.rentalId, actor!.id],
    )
    await expect(
      asOwner((s) =>
        s.sql('update rental_invoices set voided_by=null where id=$1', [historic!.id]),
      ),
    ).rejects.toThrow(/immutable/)
    await db.sql('delete from auth.users where id=$1', [actor!.id])
    expect(
      await db.sql('select voided_by,void_reason from rental_invoices where id=$1', [historic!.id]),
    ).toEqual([{ voided_by: null, void_reason: 'Historical' }])
    for (const id of [draft, voided]) {
      const row = await ledger(id)
      expect(row.settlement).toBe('not_applicable')
      expect(Number(row.outstanding_minor)).toBe(0)
    }
  }, 120_000)
})

describe('the agency summaries', () => {
  it('keep currencies apart and never add them together', async () => {
    const euros = await booking(50_000, 'EUR')
    await document(euros.rentalId, {
      number: 'INV-EUR',
      version: 1,
      totalMinor: 50_000,
      currency: 'EUR',
    })

    const rows = await asOwner((s) =>
      s.sql<{
        currency: string
        invoices_issued: number
        invoices_total_minor: number
        net_invoiced_minor: number
      }>(`select * from public.invoice_summary($1)`, [organizationId]),
    )

    const eur = rows.find((row) => row.currency.trim() === 'EUR')
    const usd = rows.find((row) => row.currency.trim() === 'USD')
    expect(eur).toBeDefined()
    expect(usd).toBeDefined()
    expect(Number(eur!.invoices_total_minor)).toBe(50_000)
    expect(Number(eur!.invoices_issued)).toBe(1)
    // Every dollar document raised above, and none of the euro one.
    expect(Number(usd!.invoices_total_minor)).toBeGreaterThan(50_000)
  }, 120_000)

  it('net the credit notes off the invoices', async () => {
    const [row] = await asOwner((s) =>
      s.sql<{
        invoices_total_minor: number
        credit_notes_total_minor: number
        net_invoiced_minor: number
      }>(`select * from public.invoice_summary($1) where currency = 'USD'`, [organizationId]),
    )
    expect(Number(row!.net_invoiced_minor)).toBe(
      Number(row!.invoices_total_minor) - Number(row!.credit_notes_total_minor),
    )
  }, 120_000)

  it('read the whole agency rather than a page of it', async () => {
    const [summary] = await asOwner((s) =>
      s.sql<{ outstanding_minor: number; outstanding_documents: number }>(
        `select * from public.invoice_summary($1) where currency = 'USD'`,
        [organizationId],
      ),
    )
    const [direct] = await asOwner((s) =>
      s.sql<{ total: number; count: number }>(
        `select coalesce(sum(outstanding_minor),0) as total, count(*) as count
           from public.invoice_ledger
          where organization_id = $1 and currency = 'USD'
            and settlement in ('unpaid','part_paid')`,
        [organizationId],
      ),
    )
    expect(Number(summary!.outstanding_minor)).toBe(Number(direct!.total))
    expect(Number(summary!.outstanding_documents)).toBe(Number(direct!.count))
  }, 120_000)

  it('report assignable money as the ledger does, not as unallocated amounts do', async () => {
    const rows = await asOwner((s) =>
      s.sql<{ currency: string; assignable_minor: number }>(
        `select currency, assignable_minor from public.money_summary($1)`,
        [organizationId],
      ),
    )
    for (const row of rows) {
      const [direct] = await asOwner((s) =>
        s.sql<{ total: number }>(
          `select coalesce(sum(allocatable_minor),0) as total from public.payment_ledger
            where organization_id = $1 and currency = $2`,
          [organizationId, row.currency],
        ),
      )
      expect(Number(row.assignable_minor)).toBe(Number(direct!.total))
    }
  }, 120_000)
})

describe('tenant isolation', () => {
  it('shows one agency nothing of another', async () => {
    const other = await signUp(db, {
      email: 'invoice-ledger-other@example.test',
      fullName: 'Other Owner',
      organizationName: 'Other Agency',
      currency: 'USD',
    })

    const mine = await asOwner((s) =>
      s.sql<{ count: number }>(`select count(*) as count from public.invoice_ledger`),
    )
    const theirs = await db.asUser(other.userId, (s) =>
      s.sql<{ count: number }>(`select count(*) as count from public.invoice_ledger`),
    )

    expect(Number(mine[0]!.count)).toBeGreaterThan(0)
    expect(Number(theirs[0]!.count)).toBe(0)

    const theirSummary = await db.asUser(other.userId, (s) =>
      s.sql(`select * from public.invoice_summary($1)`, [organizationId]),
    )
    expect(theirSummary).toHaveLength(0)
  }, 120_000)
})
