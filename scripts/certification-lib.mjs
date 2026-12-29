/**
 * The decisions behind the batched certification run, free of file and process
 * access so they can be tested. `scripts/run-certification.mjs` does the
 * spawning; this module says how the suite is divided and what the results of
 * the pieces mean when put back together.
 *
 * WHY IT EXISTS. ID-07. A full `npm run test` on this workstation has now been
 * killed three times by memory pressure, most recently at 869 lines of output
 * with zero failures -- which is not a pass, and not a failure either. The
 * cause is not the suite and not a leak: around ninety of the test files boot a
 * PostgreSQL (WASM) instance and replay the whole migration chain, and the
 * machine is also running the owner's browsers, editors and other projects'
 * dev servers. A run that cannot finish produces no evidence at all.
 *
 * Re-running the same configuration harder is the one thing that was already
 * known not to work, so this divides the suite into deterministic batches and
 * runs each with a worker cap chosen for what that batch actually costs. The
 * batches are then put back together into one report, and the existing
 * every-file-ran gate is asked about the WHOLE inventory -- because a batched
 * run that silently dropped a batch would be the same failure wearing a
 * different hat.
 */

/** Files that boot a database are the expensive ones, and are batched small. */
export function isDatabaseTest(file) {
  return String(file).replaceAll('\\', '/').startsWith('supabase/tests/')
}

/**
 * How the suite is divided.
 *
 * Deterministic: the inventory is sorted, database files are separated from
 * the rest, and each group is cut into fixed-size batches. The same inventory
 * always produces the same batches, so a failure can be reproduced by running
 * one batch rather than the whole suite again.
 *
 * The sizes are the levers. A database batch of six at one worker holds one
 * PGlite instance at a time; the rest run two at a time, which is what the
 * repository's own `maxTestThreads()` would pick on a quieter machine.
 */
export function planBatches(files, { databaseBatch = 6, uiBatch = 40 } = {}) {
  const sorted = [...files].sort()
  const database = sorted.filter(isDatabaseTest)
  const rest = sorted.filter((file) => !isDatabaseTest(file))

  const cut = (group, size, kind, workers) => {
    const batches = []
    for (let index = 0; index < group.length; index += size) {
      batches.push({ kind, workers, files: group.slice(index, index + size) })
    }
    return batches
  }

  return [
    // The expensive half first: if the machine is going to run out, it should
    // do it early rather than forty minutes in.
    ...cut(database, databaseBatch, 'database', 1),
    ...cut(rest, uiBatch, 'ui', 2),
  ].map((batch, index) => ({ ...batch, index: index + 1 }))
}

/**
 * One report out of many.
 *
 * The combined report is the shape vitest's JSON reporter produces, because
 * `scripts/check-test-files-ran.mjs` reads it and must not learn a second
 * format. `success` is true only when every batch ran and every batch
 * succeeded: a batch the machine killed leaves no report, and a combined
 * report that called itself successful anyway would be the exact failure this
 * whole mechanism exists to prevent.
 */
export function combineReports(reports, { incompleteBatches = 0 } = {}) {
  const testResults = reports.flatMap((report) =>
    Array.isArray(report?.testResults) ? report.testResults : [],
  )
  const total = (key) =>
    reports.reduce((sum, report) => sum + Number(report?.[key] ?? 0), 0)

  return {
    numTotalTestSuites: testResults.length,
    numTotalTests: total('numTotalTests'),
    numPassedTests: total('numPassedTests'),
    numFailedTests: total('numFailedTests'),
    numPendingTests: total('numPendingTests'),
    numTodoTests: total('numTodoTests'),
    success:
      incompleteBatches === 0 &&
      reports.length > 0 &&
      reports.every((report) => report?.success === true),
    testResults,
  }
}

/**
 * What to tell the person, in the terms the directive asked for: discovered,
 * executed, passed, failed, skipped, and anything that did not finish.
 *
 * `incomplete` are batches that produced no report at all -- killed, or
 * refused before they started. They are listed by the files they would have
 * covered, because "batch 7 did not finish" is not something anybody can act
 * on and "these six files have no result" is.
 */
export function describeCertification({ discovered, summary, incomplete = [], memory = [] }) {
  const lines = [
    'Certification run',
    '',
    `  Test files discovered   ${discovered}`,
    `  Test files reported     ${summary.files}`,
    `  Tests executed          ${summary.passed + summary.failed}`,
    `  Passed                  ${summary.passed}`,
    `  Failed                  ${summary.failed}`,
    `  Skipped or todo         ${summary.pending + summary.todo}`,
  ]

  if (incomplete.length > 0) {
    lines.push(
      '',
      `  ${incomplete.length} batch${incomplete.length === 1 ? '' : 'es'} produced no report:`,
      ...incomplete.flatMap((batch) => [
        `    batch ${batch.index} (${batch.kind}, ${batch.reason})`,
        ...batch.files.map((file) => `      - ${file}`),
      ]),
      '',
      'A batch with no report is not a pass and not a failure. It is a run that',
      'did not happen, and the files above have no result of any kind.',
    )
  }

  if (memory.length > 0) {
    const lowest = memory.reduce((low, point) => (point.freeGb < low.freeGb ? point : low))
    lines.push(
      '',
      `  Free memory was lowest before batch ${lowest.index}: ${lowest.freeGb.toFixed(2)} GB`,
    )
  }

  return lines.join('\n')
}

/**
 * Whether the machine has room to start a batch, and what to say if not.
 *
 * Measured against what a batch actually costs rather than a round number: one
 * PGlite instance holding a replayed schema of 250-odd migrations needs the
 * better part of a gigabyte, and a worker that cannot get it does not fail --
 * it fails to START, which vitest reports by exiting 0 with the file missing.
 */
export const MEMORY_PER_WORKER_GB = 1.1

export function memoryRefusal(freeGb, workers, perWorkerGb = MEMORY_PER_WORKER_GB) {
  const needed = workers * perWorkerGb
  if (freeGb >= needed) return null
  return [
    `Not enough free memory to start this batch: ${freeGb.toFixed(2)} GB free, ` +
      `${needed.toFixed(2)} GB needed for ${workers} worker${workers === 1 ? '' : 's'}.`,
    '',
    'Nothing has been closed and nothing has been killed: the processes using this',
    'memory belong to whoever is at the keyboard, and a certification script is the',
    'last thing that should be deciding which of them goes.',
  ].join('\n')
}
