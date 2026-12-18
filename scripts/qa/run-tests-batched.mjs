/**
 * The canonical inventory, run in bounded sequential batches.
 *
 * `npm run test` runs every test file in one vitest process. That is the right
 * default and it stays the default. But the supabase/tests files each boot a
 * PostgreSQL-WASM instance and replay every migration, so the run's peak
 * memory is high enough that a loaded machine can kill it outright — twice
 * here, both times with no test failure, which certifies nothing either way.
 *
 * Sharding alone is not an answer, because a partial run cannot answer the
 * question the gate exists for. `scripts/run-tests.mjs` knows this: it sees
 * `--shard`, calls the run narrowed, and deliberately skips the check. So this
 * runs every shard, keeps each shard's JSON report, and then asks the SAME
 * four questions of the shards added together that the single-run gate asks of
 * one report — using the same library, not a copy of it:
 *
 *   1. did every test file that exists run?
 *   2. did every file that ran execute at least one test?
 *   3. does the report contradict itself?
 *   4. has the size of the suite changed without anyone accounting for it?
 *
 * This is not a reduced standard. The file set, the configuration, the
 * assertions and the baseline are untouched; only the number of processes they
 * are spread across changes, and each shard is a fresh process, so memory is
 * actually released between batches instead of accumulating.
 *
 * A shard that fails stops the run and returns its exit code, so a failure is
 * never masked by a later green shard.
 *
 *   node scripts/qa/run-tests-batched.mjs [--batches=6] [-- <extra vitest args>]
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { globSync } from 'tinyglobby'

import {
  describeBaselineDrift,
  describeMissingFiles,
  describeRunProblems,
  describeSilentTestFiles,
  findBaselineDrift,
  findMissingTestFiles,
  findRunProblems,
  findSilentTestFiles,
  summarizeRun,
} from '../test-files-ran-lib.mjs'
import { TEST_EXCLUDE, TEST_INCLUDE } from '../test-include.mjs'

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const BASELINE_FILE = 'scripts/test-baseline.json'
const REPORT_DIR = resolve(ROOT, '.vitest-report/batched')

function parseBatches(argv) {
  const flag = argv.find((a) => a.startsWith('--batches='))
  const value = flag ? Number(flag.slice('--batches='.length)) : 6
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`--batches must be a positive integer, got ${flag ?? '(default)'}`)
  }
  return value
}

/** Runs one shard in its own process and returns its parsed JSON report. */
function runShard(index, total, extraArgs) {
  const reportPath = resolve(REPORT_DIR, `shard-${index}-of-${total}.json`)
  rmSync(reportPath, { force: true })
  process.stdout.write(`\n=== batch ${index} of ${total} ===\n`)
  const run = spawnSync(
    process.execPath,
    [
      resolve(ROOT, 'node_modules/vitest/vitest.mjs'),
      'run',
      `--shard=${index}/${total}`,
      '--reporter=default',
      '--reporter=json',
      `--outputFile.json=${reportPath}`,
      ...extraArgs,
    ],
    { cwd: ROOT, stdio: 'inherit' },
  )
  if (run.error) {
    return { fatal: `could not start vitest for batch ${index} (${run.error.message})` }
  }
  if (run.status !== 0) {
    return { fatal: `batch ${index} of ${total} failed`, status: run.status ?? 1 }
  }
  if (!existsSync(reportPath)) {
    return { fatal: `batch ${index} of ${total} left no report at ${reportPath}` }
  }
  try {
    const report = JSON.parse(readFileSync(reportPath, 'utf8'))
    if (!Array.isArray(report.testResults)) throw new Error('no "testResults" array')
    return { report }
  } catch (error) {
    return { fatal: `batch ${index} of ${total}: unreadable report (${error.message})` }
  }
}

/** The shards added together, in the shape one whole run would have produced. */
export function mergeReports(reports) {
  const merged = {
    success: reports.every((r) => r.success === true),
    numTotalTests: 0,
    numPassedTests: 0,
    numFailedTests: 0,
    numPendingTests: 0,
    numTodoTests: 0,
    testResults: [],
  }
  for (const report of reports) {
    merged.numTotalTests += Number(report.numTotalTests ?? 0)
    merged.numPassedTests += Number(report.numPassedTests ?? 0)
    merged.numFailedTests += Number(report.numFailedTests ?? 0)
    merged.numPendingTests += Number(report.numPendingTests ?? 0)
    merged.numTodoTests += Number(report.numTodoTests ?? 0)
    merged.testResults.push(...report.testResults)
  }
  return merged
}

function readBaseline() {
  const path = resolve(ROOT, BASELINE_FILE)
  if (!existsSync(path)) return null
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    console.error(`Batched run: could not read ${BASELINE_FILE} (${error.message}).`)
    return null
  }
}

function main() {
  const argv = process.argv.slice(2)
  const separator = argv.indexOf('--')
  const batches = parseBatches(separator === -1 ? argv : argv.slice(0, separator))
  const extraArgs = separator === -1 ? [] : argv.slice(separator + 1)

  mkdirSync(REPORT_DIR, { recursive: true })
  const reports = []
  for (let index = 1; index <= batches; index += 1) {
    const outcome = runShard(index, batches, extraArgs)
    if (outcome.fatal) {
      console.error(`\nBatched run: ${outcome.fatal}.`)
      return outcome.status ?? 1
    }
    reports.push(outcome.report)
  }

  const merged = mergeReports(reports)
  writeFileSync(resolve(REPORT_DIR, 'merged.json'), `${JSON.stringify(merged, null, 2)}\n`)

  const baseline = readBaseline()
  const existing = globSync(TEST_INCLUDE, { cwd: ROOT, ignore: TEST_EXCLUDE })
  const summary = summarizeRun(merged)
  let failed = false

  const missing = findMissingTestFiles(
    existing,
    merged.testResults.map((result) => result.name),
    ROOT,
  )
  if (missing.length > 0) {
    console.error(`\n${describeMissingFiles(missing)}`)
    failed = true
  }

  const silent = findSilentTestFiles(merged, ROOT, baseline?.filesAllowedToSkipEveryTest ?? [])
  if (silent.length > 0) {
    console.error(`\n${describeSilentTestFiles(silent)}`)
    failed = true
  }

  const problems = findRunProblems(merged)
  if (problems.length > 0) {
    console.error(`\n${describeRunProblems(problems)}`)
    failed = true
  }

  const drift = findBaselineDrift(summary, baseline)
  if (drift.length > 0) {
    console.error(`\n${describeBaselineDrift(drift, BASELINE_FILE)}`)
    failed = true
  }

  if (failed) return 1
  console.log(
    `\nBatched run over ${batches} batches: all ${existing.length} test files ran, ` +
      `${summary.tests} tests executed, report consistent, baseline accounted for.`,
  )
  return 0
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main())
}
