/**
 * The whole suite, in deterministic batches, on a machine that cannot hold it
 * all at once.
 *
 *   node scripts/run-certification.mjs                 the whole suite
 *   node scripts/run-certification.mjs --from 1 --to 8  batches 1 to 8 only
 *   node scripts/run-certification.mjs --combine        combine and gate
 *   node scripts/run-certification.mjs --max-workers 1  cap the concurrency
 *
 * WHY THE RANGE EXISTS. A complete run takes the better part of an hour, and
 * a run left in the background on this machine is liable to be reaped by the
 * agent harness when the system runs short of memory -- which is what happened
 * on 2026-12-29, four batches from the end. Running it as a sequence of
 * foreground chunks puts it beyond that, at the cost of having to say
 * --combine at the end. The batch plan is the same either way, so a chunked
 * run and a single run cover exactly the same files in exactly the same
 * groups.
 *
 * --combine REFUSES unless every batch in the plan has a report, so a chunked
 * run cannot be declared complete by forgetting one. Reports are stamped with
 * the commit they were produced from, and a report from a different commit is
 * rejected rather than mixed in.
 *
 * WHAT IT IS FOR. ID-07: three full runs killed by memory pressure, the last
 * at zero failures, which is evidence of nothing. This runs the same files --
 * all of them, from the same inventory `npm run test` uses -- a batch at a
 * time, with the worker cap set from what each batch costs, and then puts the
 * reports back together and asks the existing every-file-ran gate about the
 * complete inventory.
 *
 * WHAT IT IS NOT. It is not a way to make a failing suite pass, and it is not
 * a lighter gate. A batch that produces no report is reported as a batch that
 * produced no report, named file by file; the combined report cannot call
 * itself successful while one is missing; and the baseline, silent-file and
 * counts-add-up checks all run against the combined result exactly as they do
 * after an ordinary run.
 *
 * It deletes nothing and kills nothing. The memory this machine is short of
 * belongs to the person using it.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { freemem } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { globSync } from 'tinyglobby'

import {
  combineReports,
  describeCertification,
  memoryRefusal,
  planBatches,
} from './certification-lib.mjs'
import { checkTestFilesRan } from './check-test-files-ran.mjs'
import { RESULTS_FILE, summarizeRun } from './test-files-ran-lib.mjs'
import { TEST_EXCLUDE, TEST_INCLUDE } from './test-include.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const GB = 1024 ** 3

/** The commit a batch report was produced from, so two runs cannot be mixed. */
function headCommit() {
  const result = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' })
  return result.status === 0 ? String(result.stdout).trim() : 'unknown'
}

function parseArguments(argv) {
  const value = (flag) => {
    const index = argv.indexOf(flag)
    if (index === -1) return null
    const raw = Number(argv[index + 1])
    return Number.isInteger(raw) && raw > 0 ? raw : null
  }
  return {
    combineOnly: argv.includes('--combine'),
    from: value('--from'),
    to: value('--to'),
    maxWorkers: value('--max-workers'),
  }
}

function reportPathFor(index) {
  return resolve(ROOT, `.vitest-report/batch-${index}.json`)
}

/**
 * Every batch's report, refusing anything produced from another commit.
 *
 * A certification that mixed a report from before a correction with one from
 * after it would be describing a tree that never existed. The commit stamp is
 * what makes that impossible rather than merely discouraged.
 */
function collectReports(batches, commit) {
  const reports = []
  const missing = []
  const foreign = []
  for (const batch of batches) {
    const path = reportPathFor(batch.index)
    if (!existsSync(path)) {
      missing.push({ ...batch, reason: 'no report on disk' })
      continue
    }
    let parsed
    try {
      parsed = JSON.parse(readFileSync(path, 'utf8'))
    } catch {
      missing.push({ ...batch, reason: 'report could not be read' })
      continue
    }
    if (parsed.pevvyCommit !== commit) {
      foreign.push({ ...batch, reason: `produced from ${parsed.pevvyCommit ?? 'an unstamped run'}` })
      continue
    }
    reports.push(parsed)
  }
  return { reports, missing, foreign }
}

function inventory() {
  return globSync(TEST_INCLUDE, { cwd: ROOT, ignore: TEST_EXCLUDE, dot: false }).sort()
}

function runBatch(batch, commit) {
  const reportPath = reportPathFor(batch.index)
  rmSync(reportPath, { force: true })
  mkdirSync(dirname(reportPath), { recursive: true })

  const result = spawnSync(
    process.execPath,
    [
      resolve(ROOT, 'node_modules/vitest/vitest.mjs'),
      'run',
      '--reporter=default',
      '--reporter=json',
      `--outputFile.json=${reportPath}`,
      ...batch.files,
    ],
    {
      cwd: ROOT,
      stdio: 'inherit',
      env: { ...process.env, VITEST_MAX_THREADS: String(batch.workers) },
    },
  )

  try {
    const report = JSON.parse(readFileSync(reportPath, 'utf8'))
    // Stamped as it is written, so --combine can tell one run from another.
    report.pevvyCommit = commit
    writeFileSync(reportPath, JSON.stringify(report), 'utf8')
    return { report, status: result.status }
  } catch {
    return { report: null, status: result.status, error: result.error }
  }
}

function main(argv = []) {
  const options = parseArguments(argv)
  const commit = headCommit()
  const files = inventory()
  const plan = planBatches(files)
  const batches = plan.map((batch) =>
    options.maxWorkers === null
      ? batch
      : { ...batch, workers: Math.min(batch.workers, options.maxWorkers) },
  )

  console.log(
    `Certification at ${commit.slice(0, 7)}: ${files.length} test files in ` +
      `${batches.length} batches ` +
      `(${batches.filter((b) => b.kind === 'database').length} database, ` +
      `${batches.filter((b) => b.kind === 'ui').length} other).\n`,
  )

  if (options.combineOnly) return combineAndGate(batches, files, commit, [])

  const selected = batches.filter(
    (batch) =>
      (options.from === null || batch.index >= options.from) &&
      (options.to === null || batch.index <= options.to),
  )
  const chunked = selected.length !== batches.length
  if (chunked) {
    console.log(
      `Running batches ${selected[0]?.index ?? '-'} to ` +
        `${selected[selected.length - 1]?.index ?? '-'} of ${batches.length}. ` +
        `Say --combine when every batch has run.\n`,
    )
  }

  const incomplete = []
  const memory = []

  for (const batch of selected) {
    const freeGb = freemem() / GB
    memory.push({ index: batch.index, freeGb })

    const refusal = memoryRefusal(freeGb, batch.workers)
    if (refusal !== null) {
      console.error(`\nBatch ${batch.index}: ${refusal}\n`)
      incomplete.push({ ...batch, reason: 'refused, not enough free memory' })
      continue
    }

    console.log(
      `\n— Batch ${batch.index}/${batches.length} · ${batch.kind} · ` +
        `${batch.files.length} files · ${batch.workers} worker(s) · ` +
        `${freeGb.toFixed(2)} GB free —\n`,
    )
    const { report, status } = runBatch(batch, commit)
    if (report === null) {
      incomplete.push({
        ...batch,
        reason: status === null ? 'killed before it could report' : `exited ${status}, no report`,
      })
    }
  }

  if (chunked && incomplete.length === 0) {
    console.log(
      `\nBatches ${selected[0].index} to ${selected[selected.length - 1].index} done. ` +
        `Nothing is certified until --combine has run.\n`,
    )
    return 0
  }

  return combineAndGate(batches, files, commit, incomplete, memory)
}

/**
 * Put every batch back together and ask the gate about the whole inventory.
 *
 * Separate from the run so a chunked certification ends the same way a single
 * one does: there is one place that decides whether this is a pass, and it
 * looks at all thirty reports or it refuses.
 */
function combineAndGate(batches, files, commit, incomplete, memory = []) {
  const { reports, missing, foreign } = collectReports(batches, commit)
  const unusable = [...incomplete, ...missing, ...foreign]

  const combined = combineReports(reports, { incompleteBatches: unusable.length })
  const resultsPath = resolve(ROOT, RESULTS_FILE)
  mkdirSync(dirname(resultsPath), { recursive: true })
  writeFileSync(resultsPath, JSON.stringify(combined), 'utf8')

  console.log(
    `\n${describeCertification({
      discovered: files.length,
      summary: summarizeRun(combined),
      incomplete: unusable,
      memory,
    })}\n`,
  )

  if (foreign.length > 0) {
    console.error(
      `${foreign.length} batch report(s) came from another commit and were not used. ` +
        `A certification cannot be assembled from two trees.`,
    )
  }

  // The same gate an ordinary run passes through, asked about every file.
  const gate = checkTestFilesRan()
  if (unusable.length > 0) {
    console.error('Certification is incomplete: not every batch produced a usable report.')
    return 1
  }
  return gate
}

if (
  import.meta.url.startsWith('file:') &&
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(main(process.argv.slice(2)))
}
