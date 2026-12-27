/** Types for the certification capacity precondition; see check-capacity.mjs. */

export declare const REQUIRED_FREE_GB: number
export declare const COMFORTABLE_FREE_GB: number

/** One directory a certification run writes to, and what writes there. */
export interface Volume {
  what: string
  dir: string
}

/** A measured volume. `freeGb` is null when the volume could not be read. */
export interface MeasuredVolume extends Volume {
  freeGb: number | null
  reason?: string
}

/** What `statfsSync` returns, narrowed to the three fields this uses. */
export interface StatFsLike {
  bsize: number
  blocks: number
  bavail: number
}

export declare function volumesUsedBy(root?: string, temp?: string): Volume[]
export declare function freeSpace(
  volumes: readonly Volume[],
  stat?: (dir: string) => StatFsLike,
): MeasuredVolume[]
export declare function capacityRefusal(
  measured: readonly MeasuredVolume[],
  requiredGb?: number,
): string | null
export declare function capacityWarning(
  measured: readonly MeasuredVolume[],
  requiredGb?: number,
  comfortableGb?: number,
): string | null

export interface CapacityResult {
  ok: boolean
  refusal: string | null
  warning: string | null
  measured: MeasuredVolume[]
}

export declare function checkCapacity(options?: {
  root?: string
  temp?: string
  stat?: (dir: string) => StatFsLike
  requiredGb?: number
  comfortableGb?: number
}): CapacityResult
