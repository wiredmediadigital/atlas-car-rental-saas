/// <reference types="vitest/config" />
import { cpus } from 'node:os'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, URL } from 'node:url'

import packageJson from './package.json' with { type: 'json' }

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

import { TEST_EXCLUDE, TEST_INCLUDE } from './scripts/test-include.mjs'
import { STAGING_BUILD_INTENT, validateStagingEnvironment } from './scripts/staging-build-guard.mjs'
import { PRODUCT_BRAND } from './src/lib/config/brand.ts'
import { buildMarketingPrerenderManifest } from './src/features/marketing/seo/prerender.ts'
import { renderMarketingHtml } from './src/features/marketing/seo/prerender-html.ts'

/**
 * Fills `%VITE_APP_NAME%` in `index.html` (title, meta description) with the
 * same value the running app uses — `VITE_APP_NAME` if a deployment set one,
 * `PRODUCT_BRAND.name` otherwise. Vite's built-in `%ENV_VAR%` HTML replacement
 * leaves the placeholder text in place when the variable is unset, which would
 * put a literal "%VITE_APP_NAME%" in the browser tab; this plugin applies the
 * same fallback `getAppName()` already uses in src/lib/config/env.ts instead.
 */
/**
 * How many test workers may run at once.
 *
 * 84 of the test files boot a PostgreSQL (WASM) instance and replay the whole
 * migration chain, taking around thirty seconds and a lot of memory each.
 * vitest's default is one worker per core bar one — eleven here — and under
 * that much concurrent pressure a worker can miss vitest's hardcoded
 * sixty-second start timeout. The file it was assigned then never runs, and
 * vitest still exits 0.
 *
 * That happened twice in four runs during the WP5A cycle, each time taking
 * different files out of a suite that reported every test passing.
 * `scripts/check-test-files-ran.mjs` now makes it loud rather than silent; this
 * cap makes it rare. Both, because a verification chain for a financial
 * application should not be a coin toss.
 *
 * A quarter of the cores, floor two. `VITEST_MAX_THREADS` overrides it for a
 * machine or a CI runner shaped differently from this one.
 *
 * It was half the cores first. That survived two runs and then lost 25 files
 * in one, with every test that did run still passing — the binding constraint
 * is memory at worker *start*, not CPU, so a CPU-shaped cap was always going
 * to be marginal. Six concurrent PGlite instances plus whatever else the
 * machine is doing (a Docker daemon, in the run that failed) is enough to miss
 * the handshake.
 *
 * The cap is a mitigation and not the guarantee. The guarantee is
 * scripts/check-test-files-ran.mjs, which is what turned that run from a green
 * "4,570 passed" into a failure naming all 25 files.
 *
 * Set through the pool-agnostic `maxWorkers` rather than `poolOptions.threads`,
 * because vitest's default pool is forks and a threads-only cap would be
 * silently ignored — which reads as solved while changing nothing.
 */
function maxTestThreads(): number {
  const override = Number(process.env.VITEST_MAX_THREADS)
  if (Number.isInteger(override) && override > 0) return override
  return Math.max(2, Math.floor(cpus().length / 4))
}

function htmlAppNamePlugin(appName: string): Plugin {
  return {
    name: 'atlas-html-app-name',
    transformIndexHtml(html) {
      return html.replaceAll('%VITE_APP_NAME%', appName)
    },
  }
}

function marketingPrerenderPlugin(): Plugin {
  return {
    name: 'pevvy-marketing-prerender',
    apply: 'build',
    writeBundle(options) {
      const outDir = resolve(options.dir ?? 'dist')
      const shellPath = resolve(outDir, 'index.html')
      const shell = readFileSync(shellPath, 'utf8')
      writeFileSync(resolve(outDir, 'spa.html'), shell)

      for (const entry of buildMarketingPrerenderManifest()) {
        const outputPath =
          entry.path === '/' ? shellPath : resolve(outDir, entry.path.slice(1), 'index.html')
        mkdirSync(dirname(outputPath), { recursive: true })
        writeFileSync(outputPath, renderMarketingHtml(shell, entry))
      }
    },
  }
}

export default defineConfig(({ mode }) => {
  // Staging reads process variables only. In particular, it cannot inherit the
  // production-targeting .env.local or the database runner's .env.staging.local.
  const env = loadEnv(mode, mode === 'staging' ? false : process.cwd(), 'VITE_')
  if (mode === 'staging') {
    const errors = validateStagingEnvironment({
      ...env,
      PEVVY_STAGING_BUILD_INTENT: process.env.PEVVY_STAGING_BUILD_INTENT,
    })
    if (process.env.PEVVY_STAGING_BUILD_INTENT !== STAGING_BUILD_INTENT || errors.length > 0) {
      throw new Error(`Staging build blocked: ${errors.join(', ') || 'explicit-intent-required'}`)
    }
  }
  const appName = env.VITE_APP_NAME || PRODUCT_BRAND.name

  return {
    envDir: mode === 'staging' ? false : undefined,
    plugins: [react(), tailwindcss(), htmlAppNamePlugin(appName), marketingPrerenderPlugin()],
    /*
     * The version the About panel shows, taken from package.json at build time.
     *
     * Inlined as a constant rather than imported: importing the manifest would put
     * the whole dependency list in the browser bundle to display one string, and
     * declaring the version a second time in source would let the two drift until
     * the product told somebody the wrong one.
     */
    define: {
      __APP_VERSION__: JSON.stringify(packageJson.version),
    },
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      port: 5173,
      strictPort: false,
    },
    build: {
      // Hostinger serves the built `dist/` directory as static assets.
      outDir: mode === 'staging' ? 'dist-staging' : 'dist',
      /*
       * No source maps in the production bundle.
       *
       * Nothing consumes them: there is no error-monitoring service on this
       * deployment, so the only reader would be somebody with the site open in
       * developer tools. What they would get is the entire annotated source —
       * including the comments that explain where each authorization boundary is
       * and why. That is a reconnaissance aid, not a debugging aid, and it also
       * roughly triples what has to be uploaded.
       *
       * `vite dev` is unaffected: the dev server always serves maps, whatever
       * this says. Set it back to true (or 'hidden', which emits the files
       * without advertising them) only alongside something that actually reads
       * them.
       */
      sourcemap: false,
      target: 'es2022',
      // Routes are lazy-loaded, so the entry chunk is the unavoidable runtime:
      // React, the router, TanStack Query and the Supabase client. It sits just
      // above the 500 kB default (~147 kB gzipped); raising the threshold keeps
      // the warning meaningful instead of firing on every build.
      //
      // One chunk exceeds it on purpose: @react-pdf's renderer, at roughly 1.3 MB.
      // It is imported dynamically and only when somebody actually produces a
      // contract PDF, so nobody downloads a PDF engine to look at a list. The
      // warning is expected for that chunk and for no other.
      chunkSizeWarningLimit: 600,
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
      css: false,
      // Shared with scripts/check-test-files-ran.mjs, which must agree on what a test file is.
      include: TEST_INCLUDE,
      exclude: TEST_EXCLUDE,
      // Schema tests boot a real PostgreSQL (WASM) instance and apply every migration.
      testTimeout: 30_000,
      hookTimeout: 180_000,
      restoreMocks: true,
      maxWorkers: maxTestThreads(),
    },
  }
})
