/** Types for the batched certification run; see certification-lib.mjs. */

export declare const MEMORY_PER_WORKER_GB: number

/** One deterministic slice of the suite. */
export interface Batch {
  index: number
  kind: 'database' | 'ui'
  workers: number
  files: string[]
}

/** A batch that produced no report, and why. */
export interface IncompleteBatch extends Batch {
  reason: string
}

/** The shape of a vitest JSON report, narrowed to what this reads. */
export interface VitestReport {
  success?: boolean
  numTotalTests?: number
  numPassedTests?: number
  numFailedTests?: number
  numPendingTests?: number
  numTodoTests?: number
  testResults?: unknown[]
}

/** The combined report, in the same shape the JSON reporter writes. */
export interface CombinedReport {
  numTotalTestSuites: number
  numTotalTests: number
  numPassedTests: number
  numFailedTests: number
  numPendingTests: number
  numTodoTests: number
  success: boolean
  testResults: unknown[]
}

/** What `summarizeRun` returns, repeated here to avoid a cross-module import. */
export interface RunSummary {
  files: number
  tests: number
  passed: number
  failed: number
  pending: number
  todo: number
}

export declare function isDatabaseTest(file: string): boolean

export declare function planBatches(
  files: readonly string[],
  options?: { databaseBatch?: number; uiBatch?: number },
): Batch[]

export declare function combineReports(
  reports: readonly VitestReport[],
  options?: { incompleteBatches?: number },
): CombinedReport

export declare function describeCertification(options: {
  discovered: number
  summary: RunSummary
  incomplete?: readonly IncompleteBatch[]
  memory?: readonly { index: number; freeGb: number }[]
}): string

export declare function memoryRefusal(
  freeGb: number,
  workers: number,
  perWorkerGb?: number,
): string | null
