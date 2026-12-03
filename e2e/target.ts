/**
 * The browser tests' view of the target guard.
 *
 * The logic lives in `scripts/qa/e2e-target.mjs` so the canonical test chain
 * covers it — a guard against touching production that is only exercised when
 * somebody runs the browser suite is not much of a guard. This file is the
 * typed door onto it and holds nothing of its own.
 */
export {
  PRODUCTION_ORIGIN,
  PRODUCTION_PROJECT,
  resolveBaseUrl,
  STAGING_ORIGIN,
  STAGING_PROJECT,
  VIEWPORTS,
} from '../scripts/qa/e2e-target.mjs'
export type { Viewport } from '../scripts/qa/e2e-target.mjs'
