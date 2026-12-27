/**
 * T-17: the certification gate refuses to start on a machine that cannot
 * produce evidence worth trusting.
 *
 * This exists because of a specific afternoon. A full run reported a pass with
 * two of its files never executed — their workers failed to start under disk
 * pressure, and vitest exits 0 when that happens — and the next attempt died on
 * ENOSPC forty minutes in. Neither was a test failure. Both were visible in
 * milliseconds before the first test ran.
 *
 * So these assert the two things that matter about the check: that it refuses
 * when there is no room, and that it never deletes anything to make room.
 */
import { describe, expect, it, vi } from 'vitest'

import {
  COMFORTABLE_FREE_GB,
  REQUIRED_FREE_GB,
  capacityRefusal,
  capacityWarning,
  checkCapacity,
  freeSpace,
  volumesUsedBy,
} from '../../../scripts/check-capacity.mjs'
import { runTests } from '../../../scripts/run-tests.mjs'

const GB = 1024 ** 3

/** A `statfs` answer for a volume with the given free space. */
const volumeWith = (freeGb: number, blocks = 1_000_000) => ({
  bsize: 4096,
  blocks,
  bavail: (freeGb * GB) / 4096,
})

describe('what the check looks at', () => {
  it('names the two things a certification run actually writes', () => {
    const volumes = volumesUsedBy('E:/repo', 'C:/temp')
    expect(volumes.map((v) => v.dir)).toEqual(['C:/temp', 'E:/repo'])
    expect(volumes[0]!.what).toMatch(/temporary/i)
    expect(volumes[1]!.what).toMatch(/build artifacts/i)
  })

  it('counts one volume once, however many directories sit on it', () => {
    // Same bsize and blocks means the same filesystem: a single constraint.
    const measured = freeSpace(volumesUsedBy('C:/repo', 'C:/temp'), () => volumeWith(3))
    expect(measured).toHaveLength(1)
    expect(measured[0]!.what).toMatch(/temporary.*and.*build artifacts/i)
  })

  it('keeps two volumes apart when they are genuinely different', () => {
    let call = 0
    const measured = freeSpace(volumesUsedBy('E:/repo', 'C:/temp'), () =>
      call++ === 0 ? volumeWith(3, 111) : volumeWith(400, 222),
    )
    expect(measured).toHaveLength(2)
  })

  it('records an unreadable volume rather than assuming it is fine', () => {
    const measured = freeSpace(volumesUsedBy('E:/repo', 'C:/temp'), () => {
      throw new Error('no such path')
    })
    expect(measured.every((v) => v.freeGb === null)).toBe(true)
    expect(measured[0]!.reason).toBe('no such path')
  })
})

describe('when it refuses', () => {
  it('refuses below the required margin and says which volume and how much', () => {
    const measured = freeSpace(volumesUsedBy('E:/repo', 'C:/temp'), () => volumeWith(0.07))
    const refusal = capacityRefusal(measured)

    expect(refusal).not.toBeNull()
    expect(refusal).toContain('0.07 GB free')
    expect(refusal).toContain(`at least ${REQUIRED_FREE_GB} GB`)
  })

  it('explains the failure it exists to prevent, rather than only the number', () => {
    const refusal = capacityRefusal(
      freeSpace(volumesUsedBy('E:/repo', 'C:/temp'), () => volumeWith(0)),
    )
    // The dangerous half is not ENOSPC. It is a run that passes while files
    // never execute, because that one gets believed.
    expect(refusal).toMatch(/exits 0/i)
    expect(refusal).toMatch(/never executed/i)
  })

  it('promises not to delete anything, and points at what usually hides the space', () => {
    const refusal = capacityRefusal(
      freeSpace(volumesUsedBy('E:/repo', 'C:/temp'), () => volumeWith(1)),
    )
    expect(refusal).toMatch(/Nothing has been deleted/i)
    expect(refusal).toMatch(/docker ps -a --size/)
    expect(refusal).toMatch(/will not/i)
  })

  it('allows exactly the required margin, and refuses just under it', () => {
    const at = freeSpace(volumesUsedBy('E:/repo', 'C:/temp'), () => volumeWith(REQUIRED_FREE_GB))
    expect(capacityRefusal(at)).toBeNull()

    const under = freeSpace(volumesUsedBy('E:/repo', 'C:/temp'), () =>
      volumeWith(REQUIRED_FREE_GB - 0.01),
    )
    expect(capacityRefusal(under)).not.toBeNull()
  })

  it('does not refuse on a volume it could not read, having nothing to go on', () => {
    const measured = freeSpace(volumesUsedBy('E:/repo', 'C:/temp'), () => {
      throw new Error('unreadable')
    })
    expect(capacityRefusal(measured)).toBeNull()
  })
})

describe('when it warns instead', () => {
  it('runs but says so between the required and the comfortable margin', () => {
    const measured = freeSpace(volumesUsedBy('E:/repo', 'C:/temp'), () =>
      volumeWith(REQUIRED_FREE_GB + 1),
    )
    expect(capacityRefusal(measured)).toBeNull()
    expect(capacityWarning(measured)).toMatch(/Enough to run/i)
  })

  it('says nothing at all when there is plenty', () => {
    const measured = freeSpace(volumesUsedBy('E:/repo', 'C:/temp'), () =>
      volumeWith(COMFORTABLE_FREE_GB + 1),
    )
    expect(capacityWarning(measured)).toBeNull()
  })
})

describe('the gate it guards', () => {
  const full: string[] = []
  const narrowed = ['src/features/incidents/workflow.test.ts']

  it('does not spawn vitest at all when there is no room', () => {
    const spawn = vi.fn()
    const errors: string[] = []

    const code = runTests({
      args: full,
      spawn,
      check: () => 0,
      reportError: (m: string) => errors.push(m),
      capacity: () => checkCapacity({ stat: () => volumeWith(0.01) }),
    })

    expect(code).toBe(1)
    expect(spawn).not.toHaveBeenCalled()
    expect(errors.join('\n')).toMatch(/Not enough disk/i)
  })

  it('leaves a narrowed run alone, because refusing one would stop the work', () => {
    const spawn = vi.fn(() => ({ status: 0 }))

    const code = runTests({
      args: narrowed,
      spawn,
      check: () => 0,
      reportError: () => {},
      capacity: () => checkCapacity({ stat: () => volumeWith(0.01) }),
    })

    expect(code).toBe(0)
    expect(spawn).toHaveBeenCalledOnce()
  })

  it('runs and warns when the margin is thin', () => {
    const spawn = vi.fn(() => ({ status: 0 }))
    const warnings: string[] = []

    const code = runTests({
      args: full,
      spawn,
      check: () => 0,
      reportError: () => {},
      reportWarning: (m: string) => warnings.push(m),
      capacity: () => checkCapacity({ stat: () => volumeWith(REQUIRED_FREE_GB + 1) }),
    })

    expect(code).toBe(0)
    expect(spawn).toHaveBeenCalledOnce()
    expect(warnings.join('\n')).toMatch(/Enough to run/i)
  })

  it('still fails a run whose tests failed, so the check cannot mask one', () => {
    const code = runTests({
      args: full,
      spawn: () => ({ status: 1 }),
      check: () => 0,
      reportError: () => {},
      capacity: () => checkCapacity({ stat: () => volumeWith(500) }),
    })
    expect(code).toBe(1)
  })

  it('still runs the every-file-ran check when there is room', () => {
    const check = vi.fn(() => 0)
    const code = runTests({
      args: full,
      spawn: () => ({ status: 0 }),
      check,
      reportError: () => {},
      capacity: () => checkCapacity({ stat: () => volumeWith(500) }),
    })
    expect(code).toBe(0)
    expect(check).toHaveBeenCalledOnce()
  })
})
