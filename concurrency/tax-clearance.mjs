import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { startWorld, seedFixture, subscribeFixture, addCharge } from './support/world.ts'
import { migrationFiles } from '../scripts/qa/pg-harness.mjs'

const files = migrationFiles()
const cut = files.findIndex((x) => x.includes('20261211100000'))
assert.ok(cut > 0)
const w = await startWorld(files.slice(0, cut))
try {
  const s = await w.open(),
    a = await w.open(),
    b = await w.open()
  const q = s.query
  const one = async (sql, args) => (await q(sql, args))[0]
  const f = await seedFixture(s, 'past')
  await subscribeFixture(s, f.organizationId)
  await q(
    "update rentals set tax_label='Historic',tax_rate_bps=1000,deposit_minor=2000 where id=$1",
    [f.rentalId],
  )
  await addCharge(s, f.organizationId, f.rentalId, 10000)
  await s.asUser(f.ownerId)
  await q('select id from rental_issue_contract($1)', [f.rentalId])
  const issue = 'select id from rental_invoice_issue($1,gen_random_uuid())'
  const inv = await one(issue, [f.rentalId])
  await q("select id from rental_credit_note_issue($1,'Prior correction',1100,gen_random_uuid())", [
    inv.id,
  ])
  await q(
    "select id from rental_record_payment($1,4000,'inbound','rental_charge','cash',now(),null,null,gen_random_uuid())",
    [f.rentalId],
  )
  await q("select rental_record_payment($1,2000,'inbound','deposit')", [f.rentalId])
  await q("select rental_record_payment($1,500,'outbound','deposit')", [f.rentalId])
  const source = await one("select id from customer_record_credit($1,3000,'USD','inbound')", [
    f.customerId,
  ])
  await q('select payment_allocate($1,$2,1000,gen_random_uuid())', [source.id, inv.id])
  await s.reset()
  const history = async () => {
    const result = {}
    for (const t of [
      'rentals',
      'rental_line_items',
      'rental_contracts',
      'rental_invoices',
      'payments',
      'payment_allocations',
      'invoice_ledger',
      'rental_deposit_releases',
    ]) {
      result[t] = await q(
        "select to_jsonb(x)-array['tax_contract_v2','tax_default_ids','tax_selection_recorded'] as data from " +
          t +
          ' x order by 1',
      )
    }
    return result
  }
  const before = await history()
  const c1 = files.findIndex((file) => file.includes('20261212150000'))
  assert.ok(c1 > cut)
  for (const file of files.slice(cut, c1)) await s.client.query(readFileSync(file, 'utf8'))
  assert.deepEqual(await history(), before)
  const pre = await seedFixture(s, 'prec1')
  await subscribeFixture(s, pre.organizationId)
  await s.asUser(pre.ownerId)
  const tax = await one("select organization_tax_create($1,'old','Original',99750,'REG-OLD') id", [
    pre.organizationId,
  ])
  const old = await one(
    "select id from rental_create_taxed($1,$2,$2,'2039-01-01 09:00Z','2039-01-03 09:00Z',2,$3,p_daily_rate_minor=>5000,p_confirm=>true)",
    [pre.vehicleId, pre.customerId, [tax.id]],
  )
  const historical = await one(issue, [old.id])
  await q("select rental_credit_note_issue($1,'Past amount',1000,gen_random_uuid())", [
    historical.id,
  ])
  await s.reset()
  const checkpoint = await history()
  assert.ok(JSON.stringify(checkpoint.rental_invoices).includes('REG-OLD'))
  for (const file of files.slice(c1)) await s.client.query(readFileSync(file, 'utf8'))
  assert.deepEqual(await history(), checkpoint)
  await s.asUser(pre.ownerId)
  await assert.rejects(
    q("select rental_credit_note_issue($1,'Residual',null,gen_random_uuid())", [historical.id]),
    /Historical tax attribution unavailable/,
  )
  await s.reset()
  console.log('prec1 versioned 10998 and amount-only 1000 preserved')

  console.log(
    'history',
    cut,
    files.length,
    Object.values(before).map((x) => x.length),
    before.rentals.map(({ data: r }) => [
      r.subtotal_minor,
      r.tax_minor,
      r.total_minor,
      r.balance_due_minor,
    ]),
    before.invoice_ledger.map(({ data: r }) => [r.total_minor, r.settled_minor]),
  )
  assert.equal((await one('select count(*) n from rental_line_item_tax_snapshots')).n, '1')
  await s.asUser(f.ownerId)
  console.log(
    'legacy',
    (await one('select rental_tax_document_facts($1) facts', [f.rentalId])).facts,
  )
  const replace = "select id from rental_invoice_reissue($1,'Changed charges',gen_random_uuid())"
  await q("select rental_add_charge($1,'other','Extra',1,1000,true,'{}'::uuid[],5)", [f.rentalId])
  await assert.rejects(q(replace, [f.rentalId]), /Historical tax attribution unavailable/)
  assert.equal(
    (await one('select count(*) n from rental_invoices where rental_id=$1', [f.rentalId])).n,
    '2',
  )
  console.log(
    'previous partial',
    await q('select total_minor,tax_minor,settled_minor from invoice_ledger where rental_id=$1', [
      f.rentalId,
    ]),
  )
  for (const sql of [
    "select app.rebuild_line_tax_snapshots(gen_random_uuid(),'{}',1)",
    'select app.line_tax_ids(gen_random_uuid())',
  ])
    await assert.rejects(q(sql), { code: '42501' })
  console.log('denied both')
  for (const mode of [
    'c1payCredit',
    'c1payVoid',
    'c1same',
    'c1other',
    'c1full',
    'c1replace',
    'c1double',
    'c1dup',
    'c1void',
    'c1rate',
    'c1final',
    'c1fail',
    'c1cancel',
    'c1free',
    'c1show',
    'c1freeShow',
    'c1amend',
    'single',
    'amend',
    'fee',
    'issue',
    'retry',
    'replace',
    'credit',
    'reverse',
    'cancel',
    'noshow',
    'archive',
    'untaxed',
    'show',
  ]) {
    try {
      const x = await seedFixture(s, mode)
      await subscribeFixture(s, x.organizationId)
      for (const c of [s, a, b]) await c.asUser(x.ownerId)
      const ids = []
      for (const [code, rate] of [
        ['vat', 99750],
        ['local', 50000],
      ])
        ids.push(
          (
            await one('select organization_tax_create($1,$2,$2,$3,null) id', [
              x.organizationId,
              code,
              rate,
            ])
          ).id,
        )
      const { id: r } = await one(
        "select id from rental_create_taxed($1,$2,$2,'2039-01-01 09:00Z','2039-01-03 09:00Z',2,$3,p_daily_rate_minor=>5000,p_confirm=>true)",
        [x.vehicleId, x.customerId, mode === 'single' ? ids.slice(0, 1) : ids],
      )
      const race = async (sql, args, other = sql, params = args) => {
        const results = await Promise.allSettled([a.query(sql, args), b.query(other, params)])
        console.log(
          mode,
          results.map((z) => (z.status === 'fulfilled' ? 'ok' : z.reason.message)),
        )
        assert.ok(results.some((z) => z.status === 'fulfilled'))
        if (mode !== 'archive')
          assert.equal(
            results.filter((z) => z.status === 'fulfilled').length,
            mode === 'retry' ? 2 : 1,
          )
      }
      const charge = "select id from rental_add_charge($1,'other','Extra',1,1000,true,$2::uuid[],5)"
      const cancel = "select rental_cancel_taxed($1,'Cancelled',1000,$2)"
      const show = "select rental_record_no_show_taxed($1,1000,'No show',$2)"
      await b.asUser(f.ownerId)
      const [foreign] = await b.query(
        'select active_tax_count from app.organization_tax_status($1)',
        [x.organizationId],
      )
      assert.equal(foreign.active_tax_count, '0')
      await assert.rejects(
        b.query('select app.assert_tax_selection($1,$2)', [x.organizationId, ids]),
        /invalid|archived|agency/i,
      )
      await b.asUser(x.ownerId)
      if (mode.startsWith('c1')) {
        const exec = 'select rental_credit_allocate($1,$2::jsonb,$3,$4,$5) result'
        const kind = mode.slice(2)
        if (kind === 'other') await q(charge, [r, [ids[1]]])
        const original = await one(issue, [r])
        const id = original.id
        const plan = (await one(exec, [id, null, null, null, null])).result
        const line = plan.available[0].line_item_id
        const args = (amount, previous = 0, key = crypto.randomUUID(), which = line) => [
          id,
          amount === null ? null : { [which]: amount },
          previous,
          'Correction',
          key,
        ]
        const post = async (...params) => (await one(exec, args(...params))).result
        const sum = async () =>
          one(
            'select count(*) n,coalesce(sum(subtotal_minor),0) net,coalesce(sum(tax_minor),0) tax,coalesce(sum(total_minor),0) gross from rental_invoices where credits_invoice_id=$1',
            [id],
          )
        const both = async (left, right, expected) => {
          const outcomes = await Promise.allSettled([left, right])
          console.log(
            mode,
            outcomes.map((t) => (t.status === 'fulfilled' ? 'ok' : t.reason.message)),
          )
          assert.equal(outcomes.filter((t) => t.status === 'fulfilled').length, expected)
          return outcomes
        }
        let prior = 0
        if (kind === 'payCredit' || kind === 'payVoid') {
          const money = await one(
            "select id from customer_record_credit($1,3000,'USD','inbound')",
            [x.customerId],
          )
          const result = await Promise.allSettled([
            a.query('select payment_allocate($1,$2,1000,gen_random_uuid())', [money.id, id]),
            kind === 'payCredit'
              ? b.query(exec, args(1000))
              : b.query("select rental_invoice_void($1,'Concurrent void')", [id]),
          ])
          console.log(
            mode,
            result.map((z) => (z.status === 'fulfilled' ? 'ok' : z.reason.message)),
          )
          assert.ok(result.every((z) => z.status === 'fulfilled' || z.reason.code === '23514'))
          const state = await one(
            'select status,credited_minor,settled_minor from invoice_ledger where id=$1',
            [id],
          )
          if (kind === 'payCredit') {
            assert.equal(result.filter((z) => z.status === 'fulfilled').length, 2)
            assert.equal(state.credited_minor, '1150')
          } else assert.equal(result.filter((z) => z.status === 'fulfilled').length, 1)
          assert.equal(state.settled_minor, state.status === 'void' ? '0' : '1000')
          if (state.status !== 'void')
            await assert.rejects(
              q("update rental_invoices set status='void',void_reason='Direct' where id=$1", [id]),
              /cannot|credit note/,
            )
          continue
        }
        if (kind === 'fail') {
          await assert.rejects(
            q(exec, [
              id,
              { [line]: 500, [crypto.randomUUID()]: 5 },
              0,
              'Bad row',
              crypto.randomUUID(),
            ]),
            /only lines/,
          )
          await assert.rejects(post(10001), /remaining net/)
          await assert.rejects(post(-1), /positive/)
          assert.equal((await sum()).n, '0')
          continue
        }
        if (kind === 'final') {
          prior = (await post(9999)).total_minor
        }
        const first = args(kind === 'final' ? 1 : 6000, prior)
        if (kind === 'dup') {
          const z = await both(a.query(exec, first), b.query(exec, first), 2)
          assert.equal(z[0].value[0].result.id, z[1].value[0].result.id)
          assert.equal((await sum()).n, '1')
        } else if (kind === 'replace') {
          await q(charge, [r, ids])
          const outcomes = await Promise.allSettled([a.query(exec, first), b.query(replace, [r])])
          if (outcomes[1].status === 'rejected') throw outcomes[1].reason
          console.log(
            mode,
            outcomes.map((x) => x.status),
          )
        } else if (kind === 'double') {
          await post(2000)
          await q(charge, [r, ids])
          await both(a.query(replace, [r]), b.query(replace, [r]), 1)
        } else if (kind === 'void') {
          await both(
            a.query(exec, first),
            b.query("select rental_invoice_void($1,'Wrong invoice')", [id]),
            1,
          )
          if (
            (await one('select status from rental_invoices where id=$1', [id])).status === 'void'
          ) {
            assert.equal((await sum()).n, '0')
            continue
          }
        } else if (kind === 'rate') {
          await a.query("select organization_tax_update($1,'New VAT',200000,'NEW')", [ids[0]])
          const z = await post(3000)
          assert.equal(
            z.snapshot.credit_tax_document.allocations[0].components.find(
              (c) => c.tax_id === ids[0],
            ).rate_ppm,
            99750,
          )
        } else if (['cancel', 'free', 'show', 'freeShow', 'amend'].includes(kind)) {
          await q("select rental_record_payment($1,4000,'inbound','rental_charge')", [r])
          await post(2000)
          const feeTaxes = kind.startsWith('free') ? [] : ids
          await q(kind.toLowerCase().includes('show') ? show : cancel, [r, feeTaxes])
          if (kind === 'amend')
            await q('select rental_set_cancellation_fee_taxed($1,2000,$2)', [r, ids])
          const replacement = await one(replace, [r])
          const next = await one(
            'select total_minor,settled_minor,rental_paid_minor from invoice_ledger where id=$1',
            [replacement.id],
          )
          assert.equal(
            next.total_minor,
            kind === 'amend' ? '2300' : feeTaxes.length ? '1150' : '1000',
          )
          assert.equal(next.settled_minor, next.total_minor)
          assert.equal(next.rental_paid_minor, '4000')
          assert.equal(
            (await one('select count(*) n from payments where rental_id=$1', [r])).n,
            '1',
          )
        } else {
          const right =
            kind === 'other'
              ? args(500, 0, crypto.randomUUID(), plan.available[1].line_item_id)
              : args(kind === 'full' ? null : first[1][line], prior)
          await both(a.query(exec, first), b.query(exec, right), 1)
        }
        const current = await sum()
        if (
          ['replace', 'double', 'final', 'cancel', 'free', 'show', 'freeShow', 'amend'].includes(
            kind,
          )
        )
          assert.equal(current.gross, '11498')
        if (+current.gross < plan.gross_minor) await post(null, +current.gross)
        const end = await sum()
        assert.deepEqual(
          [end.net, end.tax, end.gross],
          kind === 'other' ? ['11000', '1548', '12548'] : ['10000', '1498', '11498'],
        )
        const open = await one(
          "select count(*) n from invoice_ledger where rental_id=$1 and kind='invoice' and status='issued' and credited_minor<total_minor",
          [r],
        )
        assert.equal(
          open.n,
          ['replace', 'double', 'cancel', 'free', 'show', 'freeShow', 'amend'].includes(kind)
            ? '1'
            : '0',
        )
        await b.asUser(f.ownerId)
        assert.equal(
          (await b.query('select * from invoice_credit_allocations where invoice_id=$1', [id]))
            .length,
          0,
        )
        await assert.rejects(b.query(exec, first), /denied/i)
        await assert.rejects(q('delete from invoice_credit_allocations where invoice_id=$1', [id]))
        console.log(mode, end)
        continue
      }
      if (mode === 'single') {
        const i = await one(issue, [r])
        await q("select rental_credit_note_issue($1,'Partial correction',1000,gen_random_uuid())", [
          i.id,
        ])
        await q(charge, [r, [ids[0]]])
        await q(replace, [r])
        const credits = await q(
          "select total_minor,tax_minor,snapshot->'credit_tax_document'->>'tax_attribution' attribution from rental_invoices where credits_invoice_id=$1 order by total_minor",
          [i.id],
        )
        console.log(mode, credits)
        assert.deepEqual(
          credits.map((c) => c.total_minor),
          ['1000', '9998'],
        )
        assert.ok(credits.every((c) => c.attribution === 'line_allocated'))
        assert.deepEqual(
          credits.map((c) => c.tax_minor),
          ['91', '907'],
        )
        continue
      }
      if (mode === 'amend' || mode === 'fee') {
        if (mode === 'fee') await q(cancel, [r, ids])
        await q("select organization_tax_update($1,'VAT revised',200000,'VAT2')", [ids[0]])
        if (mode === 'amend') {
          await q('select rental_reprice($1)', [r])
          await q('select rental_check_out($1,1000,100::smallint,null,now())', [r])
          await q("select rental_extend($1,'2039-01-04 09:00Z',5000,'Longer stay',1)", [r])
        } else await q('select rental_set_cancellation_fee_taxed($1,2000,$2)', [r, ids])
        console.log(
          mode,
          await q(
            'select l.kind,l.amount_minor,array_agg(s.rate_ppm order by s.rate_ppm) rates,sum(s.tax_minor) tax from rental_line_items l left join rental_line_item_tax_snapshots s on s.rental_line_item_id=l.id where rental_id=$1 group by l.id',
            [r],
          ),
        )
        continue
      }
      if (mode === 'issue') await race(issue, [r])
      else if (mode === 'retry')
        await race('select id from rental_invoice_issue($1,$2)', [r, crypto.randomUUID()])
      else if (mode === 'archive')
        await race('select organization_tax_archive($1)', [ids[0]], charge, [r, ids])
      else if (mode === 'reverse') {
        const l = await one(charge, [r, ids])
        await race("select rental_reverse_charge($1,'Incorrect charge')", [l.id])
      } else {
        const i = await one(issue, [r])
        if (mode === 'credit') {
          const credit =
            "select id from rental_credit_note_issue($1,'Correction',$2,gen_random_uuid())"
          await assert.rejects(q(credit, [i.id, 1000]), /partial multi-tax/i)
          await race(credit, [i.id, null])
          const [note] = await q(
            'select tax_minor,snapshot from rental_invoices where credits_invoice_id=$1',
            [i.id],
          )
          assert.equal(note.tax_minor, '1498')
          assert.deepEqual(
            note.snapshot.credit_tax_document.tax_document.components.map((x) => x.tax_minor),
            [998, 500],
          )
        } else if (mode === 'replace') {
          await q(charge, [r, ids])
          await race(replace, [r])
        } else {
          if (mode === 'show' || mode === 'untaxed')
            await q(mode === 'show' ? show : cancel, [r, mode === 'show' ? ids : []])
          else await race(cancel, [r, ids], mode === 'noshow' ? show : cancel)
          await q(replace, [r])
        }
      }
      const row = await one(
        `select status,total_minor,tax_minor,(select count(*) from rental_line_items where rental_id=$1) lines,(select count(*) from rental_line_item_tax_snapshots s join rental_line_items l on l.id=s.rental_line_item_id where l.rental_id=$1) components,(select array_agg(total_minor order by version) from rental_invoices where rental_id=$1) docs from rentals where id=$1`,
        [r],
      )
      const documents = await q(
        "select i.saved->'lines'->0->>'line_item_id' line_id,i.total_minor,i.credited_minor,i.settled_minor from (select l.*,d.snapshot as saved from invoice_ledger l join rental_invoices d on d.id=l.id where l.rental_id=$1 and d.kind='invoice') i",
        [r],
      )
      assert.ok(documents.every((d) => d.line_id && d.settled_minor === '0'))
      assert.equal(
        documents.filter((d) => BigInt(d.total_minor) > BigInt(d.credited_minor)).length,
        ['reverse', 'archive', 'credit'].includes(mode) ? 0 : 1,
      )
      console.log(mode, JSON.stringify(row))
      if (mode !== 'archive') {
        const amounts = {
          replace: '12648',
          cancel: '1150',
          noshow: '1150',
          untaxed: '1000',
          show: '1150',
        }
        assert.deepEqual(
          row.docs,
          mode === 'reverse'
            ? null
            : amounts[mode]
              ? ['11498', '11498', amounts[mode]]
              : mode === 'credit'
                ? ['11498', '11498']
                : ['11498'],
        )
        assert.equal(
          row.components,
          mode === 'reverse' || ['cancel', 'noshow', 'show'].includes(mode)
            ? '6'
            : ['replace', 'untaxed'].includes(mode)
              ? '4'
              : '2',
        )
      }
      assert.equal(
        row.total_minor,
        { replace: '12648', cancel: '1150', noshow: '1150', untaxed: '1000', show: '1150' }[mode] ??
          (mode === 'archive' && row.lines === '2' ? '12648' : '11498'),
      )
    } catch (e) {
      console.log(mode, e.message)
      process.exitCode = 1
    }
  }
} finally {
  await w.stop()
}
