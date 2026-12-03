/** Types for the browser-test target guard; see e2e-target.mjs. */

export declare const STAGING_ORIGIN: string
export declare const PRODUCTION_ORIGIN: string
export declare const PRODUCTION_PROJECT: string
export declare const STAGING_PROJECT: string

export interface Viewport {
  name: string
  width: number
  height: number
}

export declare const VIEWPORTS: readonly Viewport[]

/** Throws unless the target is the approved staging frontend or a local dev server. */
export declare function resolveBaseUrl(env?: Record<string, string | undefined>): string
