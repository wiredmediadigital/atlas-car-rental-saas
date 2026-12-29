import { describe, expect, it } from 'vitest'

import {
  combineReports,
  describeCertification,
  isDatabaseTest,
  memoryRefusal,
  planBatches,
} from '../../../scripts/certification-lib.mjs'

/**
 * ID-07. The batched certification run.
 *
 * WHAT MATTERS HERE is not that the batching is clever. It is that a batched
 * run cannot report a pass it did not earn. Three full runs on this machine
 * were killed by memory pressure, the last at zero failures — which reads like
 * a pass and is evidence of nothing. The whole point of running the suite in
 * pieces is defeated the moment a missing piece can go unnoticed, so these
 * tests are mostly about the missing piece.
 */
describe('how the suite is divided', () => {
  const files = [
    'src/b.test.ts',
    'supabase/tests/a.test.ts',
    'src/a.test.ts',
    'supabase/tests/b.test.ts',
  ]

  it('covers every file exactly once', () => {
    const batches = planBatches(files, { databaseBatch: 1, uiBatch: 1 })
    const covered = batches.flatMap((batch: { files: string[] }) => batch.files)

    expect(covered.sort()).toEqual([...files].sort())
    expect(new Set(covered).size).toBe(files.length)
  })

  it('produces the same batches from the same inventory', () => {
    // A failing batch has to be reproducible on its own, or the batching has
    // made the suite harder to debug rather than possible to run.
    const once = planBatches(files, { databaseBatch: 1, uiBatch: 1 })
    const again = planBatches([...files].reverse(), { databaseBatch: 1, uiBatch: 1 })
    expect(again).toEqual(once)
  })

  it('runs the database files one worker at a time, and first', () => {
    const batches = planBatches(files, { databaseBatch: 2, uiBatch: 2 })

    expect(batches[0]!.kind).toBe('database')
    expect(batches[0]!.workers).toBe(1)
    // If the machine is going to run out, it should do it in the first minute.
    const kinds = batches.map((batch: { kind: string }) => batch.kind)
    expect(kinds.indexOf('ui')).toBeGreaterThan(kinds.lastIndexOf('database'))
  })

  it('knows which files boot a database', () => {
    expect(isDatabaseTest('supabase/tests/vehicles.test.ts')).toBe(true)
    expect(isDatabaseTest('supabase\\tests\\vehicles.test.ts')).toBe(true)
    expect(isDatabaseTest('src/features/vehicles/vehicles.test.ts')).toBe(false)
  })
})

describe('putting the batches back together', () => {
  const passing = (name: string) => ({
    success: true,
    numTotalTests: 2,
    numPassedTests: 2,
    numFailedTests: 0,
    numPendingTests: 0,
    numTodoTests: 0,
    testResults: [{ name, status: 'passed', assertionResults: [{ status: 'passed' }] }],
  })

  it('adds the counts up', () => {
    const combined = combineReports([passing('a'), passing('b')])
    expect(combined.numTotalTests).toBe(4)
    expect(combined.numPassedTests).toBe(4)
    expect(combined.testResults).toHaveLength(2)
    expect(combined.success).toBe(true)
  })

  it('is not a success when a batch produced no report', () => {
    // The failure this whole mechanism exists to prevent: a run that did not
    // happen reading as a run that passed.
    const combined = combineReports([passing('a')], { incompleteBatches: 1 })
    expect(combined.success).toBe(false)
  })

  it('is not a success when any batch failed', () => {
    const failed = { ...passing('b'), success: false, numFailedTests: 1 }
    expect(combineReports([passing('a'), failed]).success).toBe(false)
  })

  it('is not a success when nothing ran at all', () => {
    expect(combineReports([]).success).toBe(false)
  })
})

describe('what it tells the person', () => {
  const summary = { files: 3, tests: 10, passed: 9, failed: 1, pending: 2, todo: 0 }

  it('names the files a missing batch would have covered', () => {
    const text = describeCertification({
      discovered: 5,
      summary,
      incomplete: [
        {
          index: 2,
          kind: 'database',
          workers: 1,
          reason: 'killed before it could report',
          files: ['x.test.ts'],
        },
      ],
    })

    // "Batch 2 did not finish" is not something anybody can act on.
    expect(text).toContain('x.test.ts')
    expect(text).toContain('killed before it could report')
    expect(text).toMatch(/did not happen/i)
  })

  it('reports discovered against reported, so a gap is visible', () => {
    const text = describeCertification({ discovered: 5, summary })
    expect(text).toContain('Test files discovered   5')
    expect(text).toContain('Test files reported     3')
  })

  it('says where memory was tightest', () => {
    const text = describeCertification({
      discovered: 5,
      summary,
      memory: [
        { index: 1, freeGb: 8 },
        { index: 2, freeGb: 1.25 },
      ],
    })
    expect(text).toContain('batch 2')
    expect(text).toContain('1.25 GB')
  })
})

describe('refusing to start a batch there is no room for', () => {
  it('refuses when the free memory is below what the workers need', () => {
    expect(memoryRefusal(0.5, 1)).toMatch(/not enough free memory/i)
    expect(memoryRefusal(1.5, 2)).toMatch(/not enough free memory/i)
  })

  it('allows a batch that fits', () => {
    expect(memoryRefusal(8, 2)).toBeNull()
  })

  it('does not propose closing anything', () => {
    // The memory belongs to whoever is at the keyboard.
    const refusal = memoryRefusal(0.5, 1)!
    expect(refusal).toMatch(/nothing has been closed/i)
    expect(refusal).not.toMatch(/\bkill\b/i)
  })
})
