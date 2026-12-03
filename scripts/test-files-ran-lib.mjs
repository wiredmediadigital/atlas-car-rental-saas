/**
 * The decisions behind the "every test file ran" gate check, free of file and
 * process access so they can be tested. scripts/check-test-files-ran.mjs
 * gathers the facts; this module says what they mean.
 *
 * Why it exists: when a vitest worker fails to start (memory pressure), the
 * file it was assigned never runs and vitest still exits 0.
 */

/** Where the JSON reporter writes, relative to the repository root. Git-ignored. */
export const RESULTS_FILE = '.vitest-report/results.json'

/** True when the root is a Windows path, whose file system ignores case. */
function isWindowsPath(path) {
  return /^[a-zA-Z]:[\\/]/.test(path)
}

/**
 * A path as a root-relative, forward-slash string, so a glob result
 * (`src\a.test.ts` or `src/a.test.ts`) and the reporter's absolute path
 * (`E:/proj/src/a.test.ts` or `E:\proj\src\a.test.ts`) compare equal.
 */
export function normalizeTestPath(path, root) {
  let value = String(path).replaceAll('\\', '/')
  const base = String(root).replaceAll('\\', '/').replace(/\/+$/, '')
  const windows = isWindowsPath(root)
  const startsWithBase = windows
    ? value.toLowerCase().startsWith(`${base.toLowerCase()}/`)
    : value.startsWith(`${base}/`)
  if (startsWithBase) value = value.slice(base.length + 1)
  return value.replace(/^(\.\/)+/, '')
}

/**
 * The files that exist but are absent from what the reporter says ran, sorted,
 * in the spelling the caller passed them in.
 *
 * Presence is the test, not outcome: a file that ran and failed, has no tests,
 * or is entirely skipped still appears in the reporter's results, and vitest's
 * own exit code already speaks for it.
 */
export function findMissingTestFiles(existingFiles, ranFiles, root) {
  const windows = isWindowsPath(root)
  const key = (path) => {
    const normal = normalizeTestPath(path, root)
    return windows ? normal.toLowerCase() : normal
  }
  const ran = new Set(ranFiles.map(key))
  return existingFiles.filter((file) => !ran.has(key(file))).sort()
}

const NARROWING_FLAGS = [
  '--shard',
  '--changed',
  '--related',
  '--dir',
  '--project',
  '--exclude',
  '--testNamePattern',
  '-t',
  '--bail',
  '--root',
  '--config',
  '--typecheck',
]

/**
 * True when the arguments choose a subset of files, so a partial run is
 * legitimate. Errs toward true: a positional argument may be a file filter or
 * the value of a flag, and either way skipping the check cannot cause a false
 * failure.
 */
export function isNarrowedRun(args) {
  return args.some(
    (arg) =>
      !arg.startsWith('-') ||
      NARROWING_FLAGS.some((flag) => arg === flag || arg.startsWith(`${flag}=`)),
  )
}

/** The failure message: names each file and says it did not run. */
export function describeMissingFiles(missing) {
  const noun = missing.length === 1 ? 'test file' : 'test files'
  return [
    `${missing.length} ${noun} did not run, so the gate cannot call this a pass:`,
    ...missing.map((file) => `  - ${file}`),
    '',
    'This is not a test failure. vitest never reported on these files, which is',
    'usually a worker that failed to start under memory pressure ("Failed to start',
    'forks worker" / "Timeout waiting for worker to respond") — vitest still exits 0',
    'when that happens. Re-run `npm run test`; if the same file keeps going missing,',
    'it is too heavy to start alongside the others.',
  ].join('\n')
}

/* ------------------------------------------------------------------------ *
 * Three more ways a green run can be hiding something.
 *
 * The check above answers "did every file run". These answer "did every file
 * that ran actually execute anything", "does the run's own report contradict
 * its passing count", and "did coverage change without anyone saying so".
 * ------------------------------------------------------------------------ */

/** An assertion status that means the test was not executed. */
const NOT_EXECUTED = new Set(['skipped', 'pending', 'todo'])

/** The run's shape, counted from the reporter rather than from its own totals. */
export function summarizeRun(report) {
  const files = Array.isArray(report?.testResults) ? report.testResults : []
  return {
    files: files.length,
    tests: Number(report?.numTotalTests ?? 0),
    passed: Number(report?.numPassedTests ?? 0),
    failed: Number(report?.numFailedTests ?? 0),
    pending: Number(report?.numPendingTests ?? 0),
    todo: Number(report?.numTodoTests ?? 0),
  }
}

/**
 * Files the reporter listed but which executed no test: empty files, and files
 * whose every test is skipped or todo. Such a file passes the did-it-run check
 * and the suite still goes green, so it has to be named separately.
 *
 * `allowed` are the paths the baseline records as deliberately silent.
 */
export function findSilentTestFiles(report, root, allowed = []) {
  const files = Array.isArray(report?.testResults) ? report.testResults : []
  const windows = /^[a-zA-Z]:[\/]/.test(root)
  const key = (path) => {
    const normal = normalizeTestPath(path, root)
    return windows ? normal.toLowerCase() : normal
  }
  const permitted = new Set(allowed.map(key))
  return files
    .filter((file) => {
      const results = Array.isArray(file?.assertionResults) ? file.assertionResults : []
      const executed = results.filter((r) => !NOT_EXECUTED.has(r?.status))
      return executed.length === 0 && !permitted.has(key(file?.name ?? ''))
    })
    .map((file) => normalizeTestPath(file?.name ?? '', root))
    .sort()
}

/**
 * Everything wrong with the run that its passing count does not reveal: a run
 * vitest did not call successful, a failed file whose assertions all passed
 * (an error raised outside any test), and totals that do not add up.
 */
export function findRunProblems(report) {
  if (!Array.isArray(report?.testResults)) {
    return ['The report has no "testResults" array, so nothing about the run can be trusted.']
  }
  const problems = []
  const summary = summarizeRun(report)

  if (report.success !== true) {
    problems.push('vitest did not report the run as successful.')
  }
  if (summary.failed > 0) {
    problems.push(`${summary.failed} test${summary.failed === 1 ? '' : 's'} failed.`)
  }
  if (summary.files === 0 || summary.tests === 0) {
    problems.push('No tests ran at all.')
  }

  const failedWholeFiles = report.testResults
    .filter((file) => {
      if (file?.status !== 'failed') return false
      const results = Array.isArray(file?.assertionResults) ? file.assertionResults : []
      return results.every((r) => r?.status !== 'failed')
    })
    .map((file) => file?.name)
  for (const name of failedWholeFiles) {
    problems.push(
      `${name} failed as a whole while every test in it passed — an error was raised outside the tests.`,
    )
  }

  const accounted = summary.passed + summary.failed + summary.pending + summary.todo
  if (summary.tests > 0 && accounted !== summary.tests) {
    problems.push(
      `The test counts do not add up: ${accounted} accounted for against ${summary.tests} reported.`,
    )
  }
  return problems
}

/** How far the run is from the recorded baseline, in either direction. */
export function findBaselineDrift(summary, baseline) {
  if (!baseline) return []
  const drift = []
  for (const what of ['files', 'tests']) {
    const expected = Number(baseline[what])
    if (!Number.isFinite(expected)) continue
    if (summary[what] !== expected) drift.push({ what, expected, actual: summary[what] })
  }
  return drift
}

/** The failure message for silent files: names each and says how to allow one. */
export function describeSilentTestFiles(silent) {
  const noun = silent.length === 1 ? 'test file' : 'test files'
  return [
    `${silent.length} ${noun} executed no test, so the gate cannot call this a pass:`,
    ...silent.map((file) => `  - ${file}`),
    '',
    'The file ran, but every test in it was skipped or todo, or it contains none.',
    'A suite goes green either way, which is exactly the case this check exists for.',
    'If the skip is deliberate, record the path in "filesAllowedToSkipEveryTest" in',
    'scripts/test-baseline.json, so the decision is written down rather than inferred.',
  ].join('\n')
}

/** The failure message for run problems. */
export function describeRunProblems(problems) {
  return [
    `The test run reported ${problems.length} problem${problems.length === 1 ? '' : 's'} that its passing count does not show:`,
    ...problems.map((problem) => `  - ${problem}`),
    '',
    'A passing count answers "did anything fail", not "did the run hold together".',
  ].join('\n')
}

/** The failure message for baseline drift, in whichever direction it moved. */
export function describeBaselineDrift(drift, baselinePath) {
  return [
    'The size of the suite has changed and nothing accounts for it:',
    ...drift.map(
      ({ what, expected, actual }) =>
        `  - ${what}: ${expected} recorded, ${actual} in this run (${actual > expected ? '+' : ''}${actual - expected})`,
    ),
    '',
    'Growth is not a failure, but it has to be deliberate. If this change is intended,',
    `update ${baselinePath} in the same commit that makes it, so every change in how`,
    'much is covered is accounted for by someone rather than discovered later.',
  ].join('\n')
}
