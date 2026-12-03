/** Types for the "every test file ran" check; see test-files-ran-lib.mjs. */

export declare const RESULTS_FILE: string
export declare function normalizeTestPath(path: string, root: string): string
export declare function findMissingTestFiles(
  existingFiles: readonly string[],
  ranFiles: readonly string[],
  root: string,
): string[]
export declare function isNarrowedRun(args: readonly string[]): boolean
export declare function describeMissingFiles(missing: readonly string[]): string

export interface RunSummary {
  files: number
  tests: number
  passed: number
  failed: number
  pending: number
  todo: number
}

export interface BaselineDrift {
  what: 'files' | 'tests'
  expected: number
  actual: number
}

export interface TestBaseline {
  files?: number
  tests?: number
  filesAllowedToSkipEveryTest?: readonly string[]
}

export declare function summarizeRun(report: unknown): RunSummary
export declare function findSilentTestFiles(
  report: unknown,
  root: string,
  allowed?: readonly string[],
): string[]
export declare function findRunProblems(report: unknown): string[]
/** Only the two figures the baseline records are read, so only those are required. */
export declare function findBaselineDrift(
  summary: Pick<RunSummary, 'files' | 'tests'>,
  baseline: TestBaseline | null,
): BaselineDrift[]
export declare function describeSilentTestFiles(silent: readonly string[]): string
export declare function describeRunProblems(problems: readonly string[]): string
export declare function describeBaselineDrift(
  drift: readonly BaselineDrift[],
  baselinePath: string,
): string
