// @vitest-environment node
/**
 * The three things a green test run can hide, and the checks that refuse to
 * let it: a file that ran but executed nothing, a run whose own report
 * contradicts its passing count, and a silent change in how much is covered.
 *
 * `supabase/tests/test-files-ran.test.ts` covers the fourth — a file that
 * never ran at all. Together they are the gate behind `npm run test`.
 *
 * Why these exist: two verification chains in the WP5A cycle reported every
 * test passing while whole test files were missing from the run. A pass rate
 * answers "did anything fail", not "was anything tested".
 */
import { describe, expect, it } from 'vitest'

import {
  describeBaselineDrift,
  describeRunProblems,
  describeSilentTestFiles,
  findBaselineDrift,
  findRunProblems,
  findSilentTestFiles,
  summarizeRun,
} from '../../scripts/test-files-ran-lib.mjs'

const ROOT = 'E:/proj'

/** A reporter entry for one file, with the assertion statuses given. */
function fileResult(name: string, statuses: readonly string[], status = 'passed') {
  return {
    name,
    status,
    message: '',
    assertionResults: statuses.map((s, i) => ({
      title: `case ${i}`,
      fullName: `case ${i}`,
      status: s,
      failureMessages: [],
    })),
  }
}

/** A whole report, with the counts derived from the files so it is self-consistent. */
function report(files: ReturnType<typeof fileResult>[], overrides: Record<string, unknown> = {}) {
  const all = files.flatMap((f) => f.assertionResults)
  const count = (s: string) => all.filter((a) => a.status === s).length
  return {
    numTotalTestSuites: files.length,
    numFailedTestSuites: files.filter((f) => f.status === 'failed').length,
    numTotalTests: all.length,
    numPassedTests: count('passed'),
    numFailedTests: count('failed'),
    numPendingTests: count('skipped') + count('pending'),
    numTodoTests: count('todo'),
    success: true,
    testResults: files,
    ...overrides,
  }
}

describe('findSilentTestFiles', () => {
  it('reports nothing when every file executed at least one test', () => {
    const r = report([
      fileResult('src/a.test.ts', ['passed']),
      fileResult('src/b.test.ts', ['passed', 'failed']),
    ])
    expect(findSilentTestFiles(r, ROOT, [])).toEqual([])
  })

  it('reports a file that ran but contains no test at all', () => {
    const r = report([fileResult('src/a.test.ts', ['passed']), fileResult('src/empty.test.ts', [])])
    expect(findSilentTestFiles(r, ROOT, [])).toEqual(['src/empty.test.ts'])
  })

  it('reports a file whose every test is skipped', () => {
    const r = report([
      fileResult('src/a.test.ts', ['passed']),
      fileResult('src/off.test.ts', ['skipped', 'skipped']),
    ])
    expect(findSilentTestFiles(r, ROOT, [])).toEqual(['src/off.test.ts'])
  })

  it('reports a file whose every test is todo', () => {
    const r = report([fileResult('src/later.test.ts', ['todo'])])
    expect(findSilentTestFiles(r, ROOT, [])).toEqual(['src/later.test.ts'])
  })

  it('does not report a file that skipped some but executed others', () => {
    const r = report([fileResult('src/partial.test.ts', ['skipped', 'passed'])])
    expect(findSilentTestFiles(r, ROOT, [])).toEqual([])
  })

  it('does not report a file the baseline records as deliberately skipped', () => {
    const r = report([fileResult('src/off.test.ts', ['skipped'])])
    expect(findSilentTestFiles(r, ROOT, ['src/off.test.ts'])).toEqual([])
  })

  it('matches the allowance regardless of separator or absolute form', () => {
    const r = report([fileResult('E:\\proj\\src\\off.test.ts', ['skipped'])])
    expect(findSilentTestFiles(r, ROOT, ['src/off.test.ts'])).toEqual([])
  })

  it('returns root-relative paths, sorted', () => {
    const r = report([
      fileResult('E:/proj/src/z.test.ts', ['skipped']),
      fileResult('E:/proj/src/a.test.ts', []),
    ])
    expect(findSilentTestFiles(r, ROOT, [])).toEqual(['src/a.test.ts', 'src/z.test.ts'])
  })
})

describe('findRunProblems', () => {
  it('finds nothing wrong with a clean run', () => {
    expect(findRunProblems(report([fileResult('src/a.test.ts', ['passed'])]))).toEqual([])
  })

  it('reports a run vitest itself did not call successful', () => {
    const r = report([fileResult('src/a.test.ts', ['passed'])], { success: false })
    expect(findRunProblems(r).join(' ')).toMatch(/did not report the run as successful/i)
  })

  it('reports a failed test even where the run claims success', () => {
    const r = report([fileResult('src/a.test.ts', ['failed'])], { success: true })
    expect(findRunProblems(r).join(' ')).toMatch(/1 test failed/i)
  })

  it('reports a failed file even where every assertion in it passed', () => {
    const r = report([fileResult('src/a.test.ts', ['passed'], 'failed')], { success: true })
    expect(findRunProblems(r).join(' ')).toMatch(/failed as a whole/i)
  })

  it('names the file that failed as a whole', () => {
    const r = report([fileResult('src/broken.test.ts', ['passed'], 'failed')], { success: true })
    expect(findRunProblems(r).join(' ')).toContain('src/broken.test.ts')
  })

  it('reports a run in which nothing ran', () => {
    expect(findRunProblems(report([])).join(' ')).toMatch(/no tests ran/i)
  })

  it('reports counts that do not add up, which is how an error outside a test shows', () => {
    const r = report([fileResult('src/a.test.ts', ['passed', 'passed'])], { numTotalTests: 5 })
    expect(findRunProblems(r).join(' ')).toMatch(/do not add up/i)
  })

  it('reports a report with no testResults array', () => {
    expect(findRunProblems({ testResults: undefined }).join(' ')).toMatch(/no "testResults"/i)
  })

  it('collects every problem rather than stopping at the first', () => {
    const r = report(
      [fileResult('src/a.test.ts', ['failed']), fileResult('src/b.test.ts', ['passed'], 'failed')],
      { success: false },
    )
    const problems = findRunProblems(r).join(' | ')
    expect(problems).toMatch(/did not report the run as successful/i)
    expect(problems).toMatch(/1 test failed/i)
    expect(problems).toMatch(/src\/b\.test\.ts failed as a whole/i)
  })
})

describe('summarizeRun', () => {
  it('counts files from the reporter rather than from the suite total', () => {
    const r = report(
      [fileResult('src/a.test.ts', ['passed']), fileResult('src/b.test.ts', ['passed'])],
      {
        numTotalTestSuites: 99,
      },
    )
    expect(summarizeRun(r).files).toBe(2)
  })

  it('carries the test total through', () => {
    expect(summarizeRun(report([fileResult('src/a.test.ts', ['passed', 'passed'])])).tests).toBe(2)
  })

  it('survives a report missing its counts', () => {
    expect(summarizeRun({}).files).toBe(0)
    expect(summarizeRun({}).tests).toBe(0)
  })
})

describe('findBaselineDrift', () => {
  const baseline = { files: 217, tests: 4682 }

  it('finds no drift when the run matches the baseline exactly', () => {
    expect(findBaselineDrift({ files: 217, tests: 4682 }, baseline)).toEqual([])
  })

  it('reports fewer files than the baseline', () => {
    const drift = findBaselineDrift({ files: 216, tests: 4682 }, baseline)
    expect(drift).toEqual([{ what: 'files', expected: 217, actual: 216 }])
  })

  it('reports more tests than the baseline, because growth must be accounted for too', () => {
    const drift = findBaselineDrift({ files: 217, tests: 4700 }, baseline)
    expect(drift).toEqual([{ what: 'tests', expected: 4682, actual: 4700 }])
  })

  it('reports both when both moved', () => {
    expect(findBaselineDrift({ files: 218, tests: 4700 }, baseline)).toHaveLength(2)
  })

  it('finds no drift when there is no baseline to compare against', () => {
    expect(findBaselineDrift({ files: 1, tests: 1 }, null)).toEqual([])
  })
})

describe('describeBaselineDrift', () => {
  it('says which way it moved and names the file to update', () => {
    const text = describeBaselineDrift(
      [{ what: 'tests', expected: 4682, actual: 4700 }],
      'scripts/test-baseline.json',
    )
    expect(text).toContain('4682')
    expect(text).toContain('4700')
    expect(text).toContain('scripts/test-baseline.json')
  })

  it('does not call growth a failure, only an unaccounted change', () => {
    const text = describeBaselineDrift([{ what: 'files', expected: 217, actual: 218 }], 'b.json')
    expect(text).toMatch(/account/i)
  })
})

describe('describeSilentTestFiles', () => {
  it('names each file and says it executed nothing', () => {
    const text = describeSilentTestFiles(['src/a.test.ts', 'src/b.test.ts'])
    expect(text).toContain('src/a.test.ts')
    expect(text).toContain('src/b.test.ts')
    expect(text).toMatch(/executed no test/i)
  })

  it('tells the reader how to record a deliberate skip', () => {
    expect(describeSilentTestFiles(['src/a.test.ts'])).toContain('filesAllowedToSkipEveryTest')
  })
})

describe('describeRunProblems', () => {
  it('lists every problem it was given', () => {
    const text = describeRunProblems(['first thing', 'second thing'])
    expect(text).toContain('first thing')
    expect(text).toContain('second thing')
  })

  it('says a passing count is not the thing being judged', () => {
    expect(describeRunProblems(['x'])).toMatch(/passing count/i)
  })
})
