/**
 * The shards added up, and the four questions asked of the sum.
 *
 * This is the half of `scripts/qa/run-tests-batched.mjs` that runs after every
 * shard has finished — except that on CI the shards ran as separate jobs on
 * separate machines, so their reports arrive as downloaded artifacts rather
 * than as values in one process.
 *
 * The accounting is the same accounting, from the same library, not a copy of
 * it: `mergeReports` from run-tests-batched.mjs, then `findMissingTestFiles`,
 * `findSilentTestFiles`, `findRunProblems` and `findBaselineDrift` from
 * `scripts/test-files-ran-lib.mjs`. The file set, the configuration, the
 * assertions and the baseline are untouched; only the number of machines they
 * were spread across changes.
 *
 * WHY THE SUM AND NOT THE PARTS. Six jobs exiting 0 says six shards found no
 * failing test. It does not say the six shards between them ran the 276 files
 * that exist, or that they ran them once each. A shard whose worker failed to
 * start drops its file and still exits 0 — that is the whole reason
 * scripts/check-test-files-ran.mjs exists — and sharding spreads that failure
 * across jobs where no single job can see it. Only the union can.
 *
 * FOUR THINGS THIS ADDS that a single-process run does not need:
 *
 *   1. The set of shards must be exactly 1..N, each present exactly once. A
 *      job that died before uploading leaves a hole, and a hole is a failure,
 *      not a smaller run.
 *   2. Every shard must have run against the same commit, and against the
 *      commit this reconciliation claims to be about. Artifacts are files;
 *      files can be stale.
 *   3. Every shard must report vitest exiting 0 in its own sidecar. A report
 *      can parse perfectly and still have come from a failed run.
 *   4. No test file may appear in more than one shard. vitest's `--shard`
 *      partitions, so an overlap means the matrix did not do what it said —
 *      two jobs running the same shard number, or a mismatched `--of`. Counted
 *      twice, a file could cover for one that was never run at all.
 *
 *   node scripts/qa/ci-reconcile-shards.mjs --dir=<artifacts> --of=<n> [--commit=<sha>]
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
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
  normalizeTestPath,
  summarizeRun,
} from '../test-files-ran-lib.mjs'
import { TEST_EXCLUDE, TEST_INCLUDE } from '../test-include.mjs'
import { mergeReports } from './run-tests-batched.mjs'

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const BASELINE_FILE = 'scripts/test-baseline.json'

/** `shard-<i>-of-<n>.json`, with the indices parsed back out of the name. */
const REPORT_NAME = /^shard-(\d+)-of-(\d+)\.json$/

function flagValue(argv, name) {
  const flag = argv.find((arg) => arg.startsWith(`--${name}=`))
  return flag ? flag.slice(`--${name}=`.length) : undefined
}

function requirePositive(argv, name) {
  const raw = flagValue(argv, name)
  if (raw === undefined) throw new Error(`--${name}=<n> is required`)
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`--${name} must be a positive integer, got "${raw}"`)
  }
  return value
}

/** Every shard report under the artifact directory, however deeply the download nested it. */
function findShardReports(directory) {
  return globSync(['**/shard-*-of-*.json'], { cwd: directory, absolute: true })
    .filter((path) => REPORT_NAME.test(basename(path)))
    .sort()
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

/**
 * Loads the shards and refuses anything about the set that does not hold
 * together, before a single test is counted. Returns the reports in shard
 * order, or the reasons the set cannot be trusted.
 */
export function collectShards(directory, expectedTotal, expectedCommit) {
  const problems = []
  const paths = findShardReports(directory)
  const byIndex = new Map()
  const commits = new Set()

  for (const path of paths) {
    const [, rawIndex, rawTotal] = REPORT_NAME.exec(basename(path))
    const index = Number(rawIndex)
    const total = Number(rawTotal)

    if (total !== expectedTotal) {
      problems.push(
        `${basename(path)} is one of ${total} shards, but this run is reconciling ${expectedTotal}.`,
      )
      continue
    }
    if (index < 1 || index > expectedTotal) {
      problems.push(`${basename(path)} names shard ${index}, which is outside 1..${expectedTotal}.`)
      continue
    }
    if (byIndex.has(index)) {
      problems.push(`Shard ${index} was uploaded more than once.`)
      continue
    }

    const metaPath = path.replace(/\.json$/, '.meta.json')
    if (!existsSync(metaPath)) {
      problems.push(
        `Shard ${index} has no ${basename(metaPath)} beside it, so nothing vouches for it.`,
      )
      continue
    }

    let meta
    let report
    try {
      meta = readJson(metaPath)
      report = readJson(path)
      if (!Array.isArray(report.testResults)) throw new Error('no "testResults" array')
    } catch (error) {
      problems.push(`Shard ${index}: unreadable report or sidecar (${error.message}).`)
      continue
    }

    if (meta.shard !== index || meta.of !== expectedTotal) {
      problems.push(
        `Shard ${index}: its sidecar calls it shard ${meta.shard} of ${meta.of}. ` +
          'The file name and the run that wrote it disagree.',
      )
      continue
    }
    if (meta.vitestStatus !== 0) {
      problems.push(
        `Shard ${index}: vitest exited ${meta.vitestStatus}, so its report is a record of a failure.`,
      )
    }
    commits.add(String(meta.commit ?? ''))
    byIndex.set(index, { report, meta })
  }

  for (let index = 1; index <= expectedTotal; index += 1) {
    if (!byIndex.has(index)) {
      problems.push(
        `Shard ${index} of ${expectedTotal} is missing. Its job never uploaded a report — ` +
          'a shard that did not finish is a failure, not a smaller run.',
      )
    }
  }

  if (commits.size > 1) {
    problems.push(
      `The shards did not all run against the same commit: ${[...commits].map((c) => c || '(unknown)').join(', ')}.`,
    )
  }
  if (expectedCommit && commits.size === 1 && ![...commits][0]) {
    problems.push(
      'No shard recorded which commit it ran against, so this reconciliation cannot be tied to one.',
    )
  }
  if (
    expectedCommit &&
    commits.size === 1 &&
    [...commits][0] &&
    [...commits][0] !== expectedCommit
  ) {
    problems.push(
      `The shards ran against ${[...commits][0]}, but this reconciliation is for ${expectedCommit}.`,
    )
  }

  const ordered = [...byIndex.keys()].sort((a, b) => a - b).map((index) => byIndex.get(index))
  return { problems, shards: ordered, commit: commits.size === 1 ? [...commits][0] : '' }
}

/**
 * Test files that more than one shard claims to have run.
 *
 * vitest's `--shard` partitions the file set, so an overlap is not a slower
 * run — it is proof the shards were not the partition they said they were, and
 * a doubled file inflates the totals enough to hide a file that never ran.
 */
export function findDuplicatedTestFiles(shards, root) {
  const seen = new Map()
  for (const { meta, report } of shards) {
    for (const result of report.testResults) {
      const file = normalizeTestPath(result?.name ?? '', root)
      const owners = seen.get(file) ?? []
      owners.push(meta.shard)
      seen.set(file, owners)
    }
  }
  return [...seen.entries()]
    .filter(([, owners]) => owners.length > 1)
    .map(([file, owners]) => `${file} ran in shards ${owners.join(', ')}`)
    .sort()
}

/**
 * Reports produced under a different checkout path cannot be matched against
 * the files on disk: every path would normalize to an absolute string and the
 * missing-file check would name all 276. Said plainly here rather than
 * discovered as a wall of false positives.
 */
export function findForeignPaths(shards, root) {
  const prefix = `${String(root).replaceAll('\\', '/')}/`
  const foreign = new Set()
  for (const { report } of shards) {
    for (const result of report.testResults) {
      const name = String(result?.name ?? '').replaceAll('\\', '/')
      const absolute = /^([a-zA-Z]:)?\//.test(name)
      if (absolute && !name.toLowerCase().startsWith(prefix.toLowerCase())) foreign.add(name)
    }
  }
  return [...foreign].sort().slice(0, 10)
}

function readBaseline() {
  const path = resolve(ROOT, BASELINE_FILE)
  if (!existsSync(path)) return { baseline: null, error: `${BASELINE_FILE} does not exist` }
  try {
    return { baseline: readJson(path), error: null }
  } catch (error) {
    return { baseline: null, error: `${BASELINE_FILE} could not be read (${error.message})` }
  }
}

/** A key=value line for the job's outputs, when GitHub gave us somewhere to put it. */
function emitOutputs(values) {
  const path = process.env.GITHUB_OUTPUT
  if (!path) return
  const lines = Object.entries(values)
    .map(([key, value]) => `${key}=${String(value).replaceAll('\n', ' ')}`)
    .join('\n')
  appendFileSync(path, `${lines}\n`)
}

function emitSummary(markdown) {
  const path = process.env.GITHUB_STEP_SUMMARY
  if (!path) return
  appendFileSync(path, `${markdown}\n`)
}

function main(argv = process.argv.slice(2)) {
  const directory = resolve(process.cwd(), flagValue(argv, 'dir') ?? '.')
  const expectedTotal = requirePositive(argv, 'of')
  const expectedCommit = flagValue(argv, 'commit') ?? process.env.GITHUB_SHA ?? ''

  const failures = []
  const { problems, shards, commit } = collectShards(directory, expectedTotal, expectedCommit)
  for (const problem of problems) failures.push(problem)

  // Without every shard there is no union to reconcile, and running the four
  // checks on a partial union would produce a wall of misleading detail.
  if (shards.length !== expectedTotal || problems.length > 0) {
    report({
      directory,
      failures,
      shards,
      expectedTotal,
      commit,
      summary: null,
      existingCount: null,
    })
    return 1
  }

  const foreign = findForeignPaths(shards, ROOT)
  if (foreign.length > 0) {
    failures.push(
      `The shard reports name test files outside this checkout (${ROOT}), for example ${foreign[0]}. ` +
        'They were produced somewhere else and cannot be reconciled against the files here.',
    )
    report({
      directory,
      failures,
      shards,
      expectedTotal,
      commit,
      summary: null,
      existingCount: null,
    })
    return 1
  }

  const duplicated = findDuplicatedTestFiles(shards, ROOT)
  if (duplicated.length > 0) {
    failures.push(
      `${duplicated.length} test file(s) ran in more than one shard, so the shards were not a partition:\n` +
        duplicated.map((line) => `  - ${line}`).join('\n'),
    )
  }

  const merged = mergeReports(shards.map((shard) => shard.report))
  writeFileSync(resolve(directory, 'merged.json'), `${JSON.stringify(merged, null, 2)}\n`)

  const { baseline, error: baselineError } = readBaseline()
  if (!baseline) {
    // In a single-process run a missing baseline only skips the drift check.
    // Here it would mean the certification gate silently stopped checking how
    // much the suite covers, which is the opposite of what this job is for.
    failures.push(
      `The recorded baseline is unusable, so the size of the suite cannot be checked: ${baselineError}.`,
    )
  }

  const existing = globSync(TEST_INCLUDE, { cwd: ROOT, ignore: TEST_EXCLUDE })
  const summary = summarizeRun(merged)

  const missing = findMissingTestFiles(
    existing,
    merged.testResults.map((result) => result.name),
    ROOT,
  )
  if (missing.length > 0) failures.push(describeMissingFiles(missing))

  const silent = findSilentTestFiles(merged, ROOT, baseline?.filesAllowedToSkipEveryTest ?? [])
  if (silent.length > 0) failures.push(describeSilentTestFiles(silent))

  const runProblems = findRunProblems(merged)
  if (runProblems.length > 0) failures.push(describeRunProblems(runProblems))

  const drift = findBaselineDrift(summary, baseline)
  if (drift.length > 0) failures.push(describeBaselineDrift(drift, BASELINE_FILE))

  report({
    directory,
    failures,
    shards,
    expectedTotal,
    commit,
    summary,
    existingCount: existing.length,
  })
  return failures.length > 0 ? 1 : 0
}

/** Everything this run can say about itself, to stdout, to the job summary and to the job's outputs. */
function report({ directory, failures, shards, expectedTotal, commit, summary, existingCount }) {
  for (const failure of failures) console.error(`\n${failure}`)

  const passed = failures.length === 0
  const record = {
    reconciled: passed,
    commit,
    shardsExpected: expectedTotal,
    shardsReconciled: shards.length,
    testFilesOnDisk: existingCount,
    testFilesRan: summary?.files ?? null,
    testsExecuted: summary?.tests ?? null,
    testsPassed: summary?.passed ?? null,
    testsFailed: summary?.failed ?? null,
    testsPending: summary?.pending ?? null,
    testsTodo: summary?.todo ?? null,
    failures,
    generatedAt: new Date().toISOString(),
  }
  // Beside merged.json, in the directory the shard reports were collected into,
  // because that is the pair the workflow uploads and the pair a reader needs
  // together: the verdict, and the evidence it was drawn from. Writing it to the
  // working directory instead put it somewhere the upload step does not look, so
  // `if-no-files-found: warn` quietly discarded the only durable record of what
  // this gate decided -- on a green run and, worse, on a red one.
  //
  // Created when it is absent, which is the case where the shard artifacts never
  // downloaded: that run must still leave a record saying so, and must fail on
  // the missing shards rather than on an ENOENT writing the report about them.
  mkdirSync(directory, { recursive: true })
  writeFileSync(resolve(directory, 'reconciliation.json'), `${JSON.stringify(record, null, 2)}\n`)

  emitOutputs({
    reconciled: passed ? 'true' : 'false',
    commit,
    shards: shards.length,
    files_on_disk: existingCount ?? '',
    files_ran: summary?.files ?? '',
    tests_executed: summary?.tests ?? '',
  })

  emitSummary(
    [
      '### Canonical inventory reconciliation',
      '',
      `| | |`,
      `| --- | --- |`,
      `| Outcome | ${passed ? 'RECONCILED' : 'NOT RECONCILED'} |`,
      `| Commit | \`${commit || 'unknown'}\` |`,
      `| Shards | ${shards.length} of ${expectedTotal} |`,
      `| Test files on disk | ${existingCount ?? 'not counted'} |`,
      `| Test files run | ${summary?.files ?? 'not counted'} |`,
      `| Tests executed | ${summary?.tests ?? 'not counted'} |`,
      `| Tests failed | ${summary?.failed ?? 'not counted'} |`,
      '',
      passed
        ? 'Every test file that exists ran exactly once across the shards, every file that ran executed at least one test, the merged report is self-consistent, and the suite is the size the baseline records.'
        : `${failures.length} problem(s) — see the job log.`,
    ].join('\n'),
  )

  if (passed) {
    console.log(
      `\nReconciled ${shards.length} shards: all ${existingCount} test files ran, ` +
        `${summary.tests} tests executed, report consistent, baseline accounted for.`,
    )
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exit(main())
  } catch (error) {
    console.error(`Shard reconciliation: ${error.message}`)
    process.exit(1)
  }
}
