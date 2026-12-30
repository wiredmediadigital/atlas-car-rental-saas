// @vitest-environment node
/**
 * ID-07 — the disposable harness stops leaving volumes behind.
 *
 * THE DEBT THIS PAYS. `scripts/qa/pg-harness.mjs` starts one throwaway
 * PostgreSQL container per concurrency test file. The `postgres` image puts
 * `/var/lib/postgresql/data` on an ANONYMOUS volume, and `docker rm --force`
 * removes the container while leaving that volume behind. A complete
 * concurrency run therefore left one orphan per file — fourteen of them,
 * roughly 1 GB, measured on 2026-12-29 — and three cleanups have been
 * performed by hand for something the harness should do itself.
 *
 * WHAT THIS ASSERTS, and what it cannot. It asserts the shape of the removal
 * — that `--volumes` is on it, and that nothing broader is — without starting
 * Docker, because a test that needs Docker cannot run in the application
 * suite and would not run on a machine short of memory, which is the machine
 * this debt exists on.
 *
 * The empirical half is the volume count taken across a certification run and
 * recorded with that run's evidence. Neither half is sufficient alone: this
 * one cannot prove Docker honours the flag, and a one-off measurement cannot
 * stop the flag being removed.
 */
import { describe, expect, it } from 'vitest'

/*
 * The harness is plain ESM with no declarations, so the contract it is being
 * held to is written out here rather than inferred. That is the right way
 * round for a test: this is the shape the concurrency runs depend on, and a
 * harness that stopped matching it should fail here.
 */
const { containerRemovalArgs } = (await import('../../scripts/qa/pg-harness.mjs')) as unknown as {
  containerRemovalArgs: (name: string) => string[]
}

describe('removing a disposable container', () => {
  it('removes the anonymous volume with it', () => {
    expect(containerRemovalArgs('pevvy-concurrency-1234-59764')).toEqual([
      'rm',
      '--force',
      '--volumes',
      'pevvy-concurrency-1234-59764',
    ])
  })

  it('names the one container and nothing else', () => {
    const args = containerRemovalArgs('pevvy-concurrency-1-2')

    // `docker rm` on one named container. Not `prune`, not a filter, not a
    // sweep of anything the harness did not create. This machine holds
    // hundreds of unrelated volumes and several dozen unrelated containers,
    // and none of them are this harness's business.
    expect(args[0]).toBe('rm')
    expect(args.filter((arg) => !arg.startsWith('--'))).toEqual(['rm', 'pevvy-concurrency-1-2'])
    for (const forbidden of ['prune', '--all', '-a', '--filter', '--stop']) {
      expect(args).not.toContain(forbidden)
    }
  })

  it('passes the container name last, so a name is never read as a flag', () => {
    expect(containerRemovalArgs('x').at(-1)).toBe('x')
  })
})
