/**
 * Fails when a green test run is hiding something.
 *
 * Reads the JSON report vitest wrote (see scripts/run-tests.mjs) and asks four
 * questions a passing count cannot answer:
 *
 *   1. Did every test file that exists actually run?   (a worker can fail to
 *      start, taking its file out of the run, while vitest still exits 0)
 *   2. Did every file that ran execute at least one test?  (a wholly skipped
 *      or empty file still goes green)
 *   3. Does the report contradict itself?  (a file failed as a whole, counts
 *      that do not add up, a run vitest did not call successful)
 *   4. Has the size of the suite changed without anyone accounting for it?
 *      (scripts/test-baseline.json)
 *
 * Exit codes: 0 all four pass, 1 one or more failed, 2 the report is missing
 * or unreadable (the check cannot vouch for the run either way).
 *
 *   node scripts/check-test-files-ran.mjs
 */
import { existsSync, readFileSync } from 'node:fs'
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
  RESULTS_FILE,
  summarizeRun,
} from './test-files-ran-lib.mjs'
import { TEST_EXCLUDE, TEST_INCLUDE } from './test-include.mjs'

/*
 * Vitest transforms these scripts when a test imports them, and `import.meta.url`
 * is not a file: URL there, so resolving it throws at module load and the test
 * file fails before its first assertion. The repository root is the same answer
 * either way.
 */
function repositoryRoot() {
  try {
    return resolve(fileURLToPath(new URL('..', import.meta.url)))
  } catch {
    // Vitest rewrites import.meta.url when a test imports this script, and the
    // result is not always a file: URL. The repository root is the same answer.
    return process.cwd()
  }
}

const ROOT = repositoryRoot()
const BASELINE_FILE = 'scripts/test-baseline.json'

/** Files on disk that match the include globs, as the root-relative paths vitest would pick up. */
function existingTestFiles() {
  return globSync(TEST_INCLUDE, {
    cwd: ROOT,
    ignore: TEST_EXCLUDE,
  })
}

/** The recorded baseline, or null when there is none to compare against. */
function readBaseline() {
  const path = resolve(ROOT, BASELINE_FILE)
  if (!existsSync(path)) return null
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    console.error(`Test-run check: could not read ${BASELINE_FILE} (${error.message}).`)
    return null
  }
}

export function checkTestFilesRan() {
  const resultsPath = resolve(ROOT, RESULTS_FILE)
  if (!existsSync(resultsPath)) {
    console.error(
      `Test-file check: vitest left no report at ${RESULTS_FILE}, so it cannot tell whether every test file ran.`,
    )
    return 2
  }
  let report
  try {
    report = JSON.parse(readFileSync(resultsPath, 'utf8'))
    if (!Array.isArray(report.testResults)) throw new Error('no "testResults" array')
  } catch (error) {
    console.error(`Test-file check: could not read ${RESULTS_FILE} (${error.message}).`)
    return 2
  }

  const baseline = readBaseline()
  const existing = existingTestFiles()
  const summary = summarizeRun(report)
  let failed = false

  const missing = findMissingTestFiles(
    existing,
    report.testResults.map((result) => result.name),
    ROOT,
  )
  if (missing.length > 0) {
    console.error(`\n${describeMissingFiles(missing)}`)
    failed = true
  }

  const silent = findSilentTestFiles(report, ROOT, baseline?.filesAllowedToSkipEveryTest ?? [])
  if (silent.length > 0) {
    console.error(`\n${describeSilentTestFiles(silent)}`)
    failed = true
  }

  const problems = findRunProblems(report)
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
    `Test-run check: all ${existing.length} test files ran, ${summary.tests} tests executed, ` +
      `report consistent, baseline accounted for.`,
  )
  return 0
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(checkTestFilesRan())
}
