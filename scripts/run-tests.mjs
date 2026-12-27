/**
 * `npm run test` — vitest, then a check that every test file actually ran.
 *
 * vitest exits 0 when a worker fails to start and its test file never runs.
 * This runs vitest with the JSON reporter alongside the default one (human
 * output unchanged), then compares the report with the files on disk.
 *
 * Extra arguments pass straight to vitest. A run that picks a subset of files
 * (a filename, --shard, --changed, ...) is partial by intent, so the check is
 * skipped. If vitest itself fails, its exit code is returned and the check is
 * not run: a failing file is reported by vitest and must not be masked.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { checkCapacity } from './check-capacity.mjs'
import { checkTestFilesRan } from './check-test-files-ran.mjs'
import { isNarrowedRun, RESULTS_FILE } from './test-files-ran-lib.mjs'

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

/**
 * Turns vitest's outcome into this script's exit code. `spawn` runs vitest and
 * returns a spawnSync-style result; `check` is the every-file-ran check. Both
 * are injected so the property that matters most — a non-zero vitest exit is
 * never swallowed — can be tested.
 */
export function runTests({ args, spawn, check, reportError, capacity, reportWarning = () => {} }) {
  /*
   * T-17. Before anything expensive, ask whether this machine can produce a run
   * worth trusting.
   *
   * A full run was lost twice on 2026-12-27, neither time to the code: once to
   * workers that failed to start under disk pressure -- which vitest reports as
   * an unhandled error while still exiting 0, so the run read as a pass with
   * two files that never executed -- and once to ENOSPC forty minutes in. Both
   * were detectable in milliseconds. A narrowed run is left alone: it is cheap,
   * and refusing one would make the check the thing that stops work.
   */
  if (capacity !== undefined && !isNarrowedRun(args)) {
    const room = capacity()
    if (!room.ok) {
      reportError(room.refusal)
      return 1
    }
    if (room.warning !== null) reportWarning(room.warning)
  }

  const run = spawn(args)
  if (run.error) {
    reportError(`Test run: could not start vitest (${run.error.message}).`)
    return 1
  }
  if (run.status !== 0) return run.status ?? 1
  if (isNarrowedRun(args)) return 0
  return check()
}

function spawnVitest(args) {
  const resultsPath = resolve(ROOT, RESULTS_FILE)
  // A stale report from an earlier run must never satisfy this one.
  rmSync(resultsPath, { force: true })
  mkdirSync(dirname(resultsPath), { recursive: true })
  return spawnSync(
    process.execPath,
    [
      resolve(ROOT, 'node_modules/vitest/vitest.mjs'),
      'run',
      '--reporter=default',
      '--reporter=json',
      `--outputFile.json=${resultsPath}`,
      ...args,
    ],
    { cwd: ROOT, stdio: 'inherit' },
  )
}

if (
  import.meta.url.startsWith('file:') &&
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(
    runTests({
      args: process.argv.slice(2),
      spawn: spawnVitest,
      check: checkTestFilesRan,
      capacity: () => checkCapacity(),
      reportError: (message) => console.error(message),
      reportWarning: (message) => console.warn(message),
    }),
  )
}
