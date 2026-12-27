/**
 * Does this machine have room to produce certification evidence?
 *
 * WHY THIS EXISTS. On 2026-12-27 a full certification run was lost twice in one
 * afternoon, and neither time because of the code. The first run reported a
 * pass with two of its files never executed: their workers failed to start
 * under memory and disk pressure, and vitest exits 0 when that happens.
 * `check-test-files-ran.mjs` caught it by counting files, which is the only
 * reason it was caught at all. The second run died on ENOSPC forty minutes in,
 * with the volume holding the temporary directory at zero bytes free of 488 GB.
 * The concurrency suite then lost Docker entirely to the same condition.
 *
 * None of that is a test failure, and all of it is detectable in milliseconds
 * before the first test runs. A gate that cannot tell "the code is wrong" from
 * "the machine was full" is not evidence, and forty minutes is an expensive
 * way to find out.
 *
 * WHAT IT DOES NOT DO. It deletes nothing -- no container, image, volume,
 * cache or workspace file. A certification script is the last place that should
 * be making room by removing things somebody else may want. It reports what it
 * found and refuses, and the person decides what goes.
 */
import { statfsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/**
 * Below this, a full run is refused.
 *
 * Measured rather than guessed: one PGlite database test holds a replayed
 * schema of 240-odd migrations in a temporary file, the suite runs several at
 * once, and the guarded build writes a 226-file artifact. The observed failure
 * had 0 GB; the run before it completed with roughly 3 GB to spare and still
 * lost two workers. 5 GB is the first number at which a full run has actually
 * been seen to finish cleanly, with the margin stated rather than implied.
 */
export const REQUIRED_FREE_GB = 5

/** Below this it runs, and says that it is closer than it should be. */
export const COMFORTABLE_FREE_GB = 15

const GB = 1024 ** 3

/** The volumes a certification run actually writes to, and what writes there. */
export function volumesUsedBy(root = ROOT, temp = tmpdir()) {
  return [
    { what: 'test temporary files and PGlite databases', dir: temp },
    { what: 'build artifacts, reports and the worktree', dir: root },
  ]
}

/**
 * Free space per distinct volume.
 *
 * `statfsSync` is used rather than shelling out to `wmic` or `df`: it is in the
 * standard library on every platform this runs on, and a capacity check that
 * spawns a process to find out whether there is room to spawn processes has an
 * obvious flaw.
 */
export function freeSpace(volumes, stat = statfsSync) {
  const seen = new Map()
  for (const volume of volumes) {
    let info
    try {
      info = stat(volume.dir)
    } catch (error) {
      seen.set(volume.dir, {
        ...volume,
        freeGb: null,
        reason: error instanceof Error ? error.message : 'unreadable',
      })
      continue
    }
    const freeGb = (info.bavail * info.bsize) / GB
    // Two directories on one volume are one constraint, not two.
    const key = `${info.bsize}:${info.blocks}`
    const existing = seen.get(key)
    if (existing) existing.what = `${existing.what}, and ${volume.what}`
    else seen.set(key, { ...volume, freeGb })
  }
  return [...seen.values()]
}

/** `null` when there is room, or the sentence explaining why there is not. */
export function capacityRefusal(measured, requiredGb = REQUIRED_FREE_GB) {
  const short = measured.filter((v) => v.freeGb !== null && v.freeGb < requiredGb)
  if (short.length === 0) return null

  const lines = short.map(
    (v) => `  ${v.dir}\n    ${v.freeGb.toFixed(2)} GB free, holding ${v.what}`,
  )
  return [
    `Not enough disk to produce a certification run worth trusting.`,
    ``,
    ...lines,
    ``,
    `A full run needs at least ${requiredGb} GB on each of these. Below that, workers`,
    `fail to start and vitest still exits 0, so the run reports a pass with files`,
    `that never executed -- which is how this check came to exist.`,
    ``,
    `Nothing has been deleted. On Windows, "docker ps -a --size" finds container`,
    `layers that "docker volume ls" cannot see, and Docker's WSL disk only shrinks`,
    `when it is compacted. Decide what goes; this script will not.`,
  ].join('\n')
}

/** A sentence when the run will proceed but the margin is thin, or null. */
export function capacityWarning(
  measured,
  requiredGb = REQUIRED_FREE_GB,
  comfortableGb = COMFORTABLE_FREE_GB,
) {
  const thin = measured.filter(
    (v) => v.freeGb !== null && v.freeGb >= requiredGb && v.freeGb < comfortableGb,
  )
  if (thin.length === 0) return null
  return thin
    .map(
      (v) =>
        `Capacity: ${v.dir} has ${v.freeGb.toFixed(2)} GB free, holding ${v.what}. ` +
        `Enough to run, less than the ${comfortableGb} GB that has reliably been enough.`,
    )
    .join('\n')
}

/**
 * The whole check: `{ ok, refusal, warning, measured }`.
 *
 * Pure apart from the injected `stat`, so the refusal wording and the
 * single-volume collapsing are testable without a full disk.
 */
export function checkCapacity({
  root = ROOT,
  temp = tmpdir(),
  stat = statfsSync,
  requiredGb = REQUIRED_FREE_GB,
  comfortableGb = COMFORTABLE_FREE_GB,
} = {}) {
  const measured = freeSpace(volumesUsedBy(root, temp), stat)
  const refusal = capacityRefusal(measured, requiredGb)
  return {
    ok: refusal === null,
    refusal,
    warning: refusal === null ? capacityWarning(measured, requiredGb, comfortableGb) : null,
    measured,
  }
}

if (
  import.meta.url.startsWith('file:') &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const result = checkCapacity()
  for (const volume of result.measured) {
    const free =
      volume.freeGb === null
        ? `unreadable (${volume.reason})`
        : `${volume.freeGb.toFixed(2)} GB free`
    console.log(`${volume.dir}: ${free} -- ${volume.what}`)
  }
  if (result.refusal !== null) {
    console.error(`\n${result.refusal}`)
    process.exit(1)
  }
  if (result.warning !== null) console.warn(`\n${result.warning}`)
  console.log('\nCapacity check: enough room for a full run.')
}
