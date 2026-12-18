/**
 * One shard of the canonical inventory, run in its own CI job.
 *
 * `scripts/qa/run-tests-batched.mjs` runs every shard sequentially in one
 * process and reconciles them at the end. On a remote runner the shards run as
 * separate jobs on separate machines, so the two halves of that script have to
 * be separable: this is the half that runs a shard, and
 * `scripts/qa/ci-reconcile-shards.mjs` is the half that adds them up.
 *
 * The argument vector handed to vitest is deliberately the same one
 * `runShard()` in run-tests-batched.mjs builds, and the report file is given
 * the same `shard-<i>-of-<n>.json` name, so a CI shard report and a local batch
 * report are the same artifact. (It is copied rather than imported because
 * run-tests-batched.mjs does not export `runShard` and is not ours to change.)
 *
 * WHAT THIS ADDS over calling vitest from the workflow directly:
 *
 *   1. vitest exiting 0 having written no report is treated as a failure. That
 *      is the exact silent-drop class this whole architecture exists for, and a
 *      shell step that only checks the exit code would upload nothing and let
 *      the reconciler blame a "missing shard" instead of naming the cause.
 *   2. A meta sidecar records which shard this was, of how many, against which
 *      commit, and what vitest exited with. The reconciler refuses a set of
 *      reports that does not agree with itself — a stale artifact from another
 *      commit, a matrix that ran shard 3 twice, a shard that failed but whose
 *      report still parses.
 *
 *   node scripts/qa/ci-test-shard.mjs --shard=<i> --of=<n> [-- <extra vitest args>]
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)))

/** Where a CI shard leaves its report, relative to the repository root. Git-ignored via .vitest-report/. */
export const SHARD_REPORT_DIR = '.vitest-report/ci-shards'

/** The report file name for a shard. The reconciler parses the indices back out of it. */
export function shardReportName(index, total) {
  return `shard-${index}-of-${total}.json`
}

/** The sidecar that says what the report beside it is, and what produced it. */
export function shardMetaName(index, total) {
  return `shard-${index}-of-${total}.meta.json`
}

/** `--name=<positive integer>`, or a stated failure. No defaults: a shard must be asked for by number. */
function requirePositive(argv, name) {
  const flag = argv.find((arg) => arg.startsWith(`--${name}=`))
  if (!flag) throw new Error(`--${name}=<n> is required`)
  const value = Number(flag.slice(`--${name}=`.length))
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`--${name} must be a positive integer, got "${flag}"`)
  }
  return value
}

/**
 * The commit this shard ran against. GitHub sets GITHUB_SHA for every job in a
 * run, so every shard of one run agrees by construction; `--commit=` is for
 * running this outside Actions. Empty rather than invented when neither is set:
 * the reconciler can then say the identity is unknown instead of comparing
 * two guesses and finding them equal.
 */
function commitOf(argv) {
  const flag = argv.find((arg) => arg.startsWith('--commit='))
  if (flag) return flag.slice('--commit='.length)
  return process.env.GITHUB_SHA ?? ''
}

export function main(argv = process.argv.slice(2)) {
  const separator = argv.indexOf('--')
  const flags = separator === -1 ? argv : argv.slice(0, separator)
  const extraArgs = separator === -1 ? [] : argv.slice(separator + 1)

  const index = requirePositive(flags, 'shard')
  const total = requirePositive(flags, 'of')
  if (index > total) {
    console.error(`Shard ${index} of ${total}: there is no such shard.`)
    return 1
  }
  const commit = commitOf(flags)

  const reportDir = resolve(ROOT, SHARD_REPORT_DIR)
  mkdirSync(reportDir, { recursive: true })
  const reportPath = resolve(reportDir, shardReportName(index, total))
  const metaPath = resolve(reportDir, shardMetaName(index, total))
  // A stale report from an earlier attempt must never be uploaded as this one.
  rmSync(reportPath, { force: true })
  rmSync(metaPath, { force: true })

  process.stdout.write(`\n=== shard ${index} of ${total} (${commit || 'commit unknown'}) ===\n`)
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

  const status = run.error ? null : (run.status ?? 1)
  let files = null
  let tests = null
  let readError = null

  if (existsSync(reportPath)) {
    try {
      const report = JSON.parse(readFileSync(reportPath, 'utf8'))
      if (!Array.isArray(report.testResults)) throw new Error('no "testResults" array')
      files = report.testResults.length
      tests = Number(report.numTotalTests ?? 0)
    } catch (error) {
      readError = error.message
    }
  }

  // Written whatever happened, so the reconciler is told about a shard that
  // failed rather than having to infer it from an absence.
  writeFileSync(
    metaPath,
    `${JSON.stringify(
      {
        shard: index,
        of: total,
        commit,
        vitestStatus: status,
        reportWritten: existsSync(reportPath),
        reportError: readError,
        files,
        tests,
        runId: process.env.GITHUB_RUN_ID ?? '',
        runAttempt: process.env.GITHUB_RUN_ATTEMPT ?? '',
        generatedAt: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
  )

  if (run.error) {
    console.error(`\nShard ${index} of ${total}: could not start vitest (${run.error.message}).`)
    return 1
  }
  if (status !== 0) {
    console.error(`\nShard ${index} of ${total}: vitest exited ${status}.`)
    return status
  }
  if (!existsSync(reportPath)) {
    console.error(
      `\nShard ${index} of ${total}: vitest exited 0 and wrote no report to ${reportPath}.\n` +
        'A run that cannot say what it ran has certified nothing, whatever it exited with.',
    )
    return 1
  }
  if (readError) {
    console.error(`\nShard ${index} of ${total}: unreadable report (${readError}).`)
    return 1
  }

  console.log(`\nShard ${index} of ${total}: ${files} test files, ${tests} tests, report written.`)
  return 0
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exit(main())
  } catch (error) {
    console.error(`Shard run: ${error.message}`)
    process.exit(1)
  }
}
