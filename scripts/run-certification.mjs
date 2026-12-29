/**
 * The whole suite, in deterministic batches, on a machine that cannot hold it
 * all at once.
 *
 *   node scripts/run-certification.mjs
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
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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

function inventory() {
  return globSync(TEST_INCLUDE, { cwd: ROOT, ignore: TEST_EXCLUDE, dot: false }).sort()
}

function runBatch(batch) {
  const reportPath = resolve(ROOT, `.vitest-report/batch-${batch.index}.json`)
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
    return { report: JSON.parse(readFileSync(reportPath, 'utf8')), status: result.status }
  } catch {
    return { report: null, status: result.status, error: result.error }
  }
}

function main() {
  const files = inventory()
  const batches = planBatches(files)
  console.log(
    `Certification: ${files.length} test files in ${batches.length} batches ` +
      `(${batches.filter((b) => b.kind === 'database').length} database, ` +
      `${batches.filter((b) => b.kind === 'ui').length} other).\n`,
  )

  const reports = []
  const incomplete = []
  const memory = []

  for (const batch of batches) {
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
    const { report, status } = runBatch(batch)
    if (report === null) {
      incomplete.push({
        ...batch,
        reason: status === null ? 'killed before it could report' : `exited ${status}, no report`,
      })
      continue
    }
    reports.push(report)
  }

  const combined = combineReports(reports, { incompleteBatches: incomplete.length })
  const resultsPath = resolve(ROOT, RESULTS_FILE)
  mkdirSync(dirname(resultsPath), { recursive: true })
  writeFileSync(resultsPath, JSON.stringify(combined), 'utf8')

  console.log(
    `\n${describeCertification({
      discovered: files.length,
      summary: summarizeRun(combined),
      incomplete,
      memory,
    })}\n`,
  )

  // The same gate an ordinary run passes through, asked about every file.
  const gate = checkTestFilesRan()
  if (incomplete.length > 0) {
    console.error('Certification is incomplete: at least one batch produced no report.')
    return 1
  }
  return gate
}

if (
  import.meta.url.startsWith('file:') &&
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(main())
}
