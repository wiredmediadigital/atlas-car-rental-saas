/**
 * The real-PostgreSQL concurrency suite, one file at a time, with the owner's
 * memory floor enforced before each of them.
 *
 *   node scripts/run-concurrency-certification.mjs
 *   node scripts/run-concurrency-certification.mjs --only release-d
 *
 * WHY THIS EXISTS. `npm run test:concurrency` runs the whole suite in one
 * vitest invocation. That is the right thing for a developer and the wrong
 * thing for a certification, for two reasons:
 *
 *   1. THE FLOOR IS PER BATCH. The standing requirement is at least 8 GB of
 *      free physical memory, measured as the LOWEST OF THREE SAMPLES, taken
 *      before each sequential batch. One check at the start of an hour-long
 *      run is not that. Each file here stands up its own PostgreSQL container
 *      and replays the whole migration history into it, so each file is a
 *      batch and each file gets its own three samples.
 *
 *   2. A REFUSAL MUST BE REPORTED, NOT SWALLOWED. A file this script declines
 *      to start is named in the summary as unexecuted, with the readings that
 *      caused it, and the run exits non-zero. An unexecuted test is not a
 *      passing test, and the difference has to survive into the evidence.
 *
 * WHAT IT WILL NOT DO. It does not lower the floor, average the samples, retry
 * until a sample is kind, free memory, stop containers it did not start, or
 * kill anything. If the machine cannot meet the requirement, the answer is
 * that the machine cannot meet the requirement.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { freemem } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { globSync } from 'tinyglobby'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const GB = 1024 ** 3

/**
 * The owner's threshold. It is not a tuning parameter and there is no flag to
 * change it: a run that needed the floor moved is a run that proves nothing
 * about a release that requires the floor.
 */
const MIN_FREE_GB = 8

/** Three readings, lowest governs. Taken back to back, not averaged. */
function sampleFreeGb() {
  const samples = [freemem() / GB, freemem() / GB, freemem() / GB]
  return { samples, lowest: Math.min(...samples) }
}

function headCommit() {
  const result = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' })
  return result.status === 0 ? String(result.stdout).trim() : 'unknown'
}

function headTree() {
  const result = spawnSync('git', ['rev-parse', 'HEAD^{tree}'], { cwd: ROOT, encoding: 'utf8' })
  return result.status === 0 ? String(result.stdout).trim() : 'unknown'
}

function parseArguments(argv) {
  const index = argv.indexOf('--only')
  return { only: index === -1 ? null : (argv[index + 1] ?? null) }
}

function main(argv = []) {
  const options = parseArguments(argv)
  const commit = headCommit()
  const tree = headTree()

  const all = globSync(['concurrency/**/*.concurrency.test.ts'], { cwd: ROOT, dot: false }).sort()
  const files = options.only ? all.filter((file) => file.includes(options.only)) : all

  if (files.length === 0) {
    console.error('No concurrency files matched. Refusing to report an empty run as a pass.')
    return 1
  }

  console.log(
    `Concurrency certification at ${commit.slice(0, 7)}: ${files.length} file(s)` +
      `${options.only ? ` matching "${options.only}"` : ''}.`,
  )
  console.log(
    `Floor: ${MIN_FREE_GB} GB free physical memory, lowest of three samples, before each file.\n`,
  )

  const results = []

  for (const [index, file] of files.entries()) {
    const memory = sampleFreeGb()
    const readings = memory.samples.map((value) => value.toFixed(2)).join(' / ')

    console.log(`— ${index + 1}/${files.length} · ${file}`)
    console.log(`  free memory: ${readings} GB, lowest ${memory.lowest.toFixed(2)} GB`)

    if (memory.lowest < MIN_FREE_GB) {
      console.error(
        `  REFUSED: ${memory.lowest.toFixed(2)} GB free, ${MIN_FREE_GB} GB required. ` +
          `Not started, and not counted as passing.\n`,
      )
      results.push({
        file,
        status: 'refused',
        reason: `lowest free memory ${memory.lowest.toFixed(2)} GB is below the ${MIN_FREE_GB} GB floor`,
        samples: memory.samples,
        lowestFreeGb: memory.lowest,
      })
      continue
    }

    const started = Date.now()
    const run = spawnSync(
      process.execPath,
      [
        resolve(ROOT, 'node_modules/vitest/vitest.mjs'),
        'run',
        '--config',
        resolve(ROOT, 'concurrency/vitest.config.ts'),
        file,
      ],
      { cwd: ROOT, stdio: 'inherit', env: process.env },
    )
    const seconds = Math.round((Date.now() - started) / 1000)

    results.push({
      file,
      status: run.status === 0 ? 'passed' : 'failed',
      exitCode: run.status,
      seconds,
      samples: memory.samples,
      lowestFreeGb: memory.lowest,
    })
    console.log(`  ${run.status === 0 ? 'passed' : 'FAILED'} in ${seconds}s\n`)
  }

  const passed = results.filter((result) => result.status === 'passed')
  const failed = results.filter((result) => result.status === 'failed')
  const refused = results.filter((result) => result.status === 'refused')

  const summary = {
    commit,
    tree,
    floorGb: MIN_FREE_GB,
    discovered: files.length,
    passed: passed.length,
    failed: failed.length,
    refused: refused.length,
    lowestFreeGbAcrossRun: results.length
      ? Math.min(...results.map((result) => result.lowestFreeGb))
      : null,
    results,
  }

  mkdirSync(resolve(ROOT, '.vitest-report'), { recursive: true })
  writeFileSync(
    resolve(ROOT, '.vitest-report/concurrency-summary.json'),
    JSON.stringify(summary, null, 2),
    'utf8',
  )

  console.log('Concurrency certification')
  console.log(`  Files discovered   ${summary.discovered}`)
  console.log(`  Passed             ${summary.passed}`)
  console.log(`  Failed             ${summary.failed}`)
  console.log(`  Unexecuted         ${summary.refused}`)
  for (const result of refused) console.log(`    - ${result.file}: ${result.reason}`)
  for (const result of failed) console.log(`    ! ${result.file}: exit ${result.exitCode}`)

  if (failed.length > 0 || refused.length > 0) {
    console.error(
      '\nThis is not a clean concurrency certification. A file that did not run is reported ' +
        'as a file that did not run.',
    )
    return 1
  }

  console.log('\nEvery concurrency file ran and passed.')
  return 0
}

process.exitCode = main(process.argv.slice(2))
