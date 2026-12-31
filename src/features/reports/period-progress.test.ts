import { describe, expect, it } from 'vitest'

import { periodProgress, resolveReportPeriod } from './period'

/*
 * RD-4, actual versus projected reporting periods.
 *
 * A window that runs past today covers a part of a period, and the toolbar
 * said only how long the whole period was. That number is the denominator of
 * every utilisation figure on the screen, so "This month · 31 days" on the
 * fifth invites a comparison with a full month that is not like for like.
 *
 * Nothing here projects anything. It reports what has elapsed.
 */

const ZONE = 'Europe/Lisbon'

describe('how much of the selected window has actually happened', () => {
  it('counts a finished month as complete', () => {
    const now = new Date('2026-07-10T12:00:00Z')
    const period = resolveReportPeriod('last-month', ZONE, now)

    const progress = periodProgress(period, ZONE, now)

    expect(progress.isComplete).toBe(true)
    expect(progress.elapsedDays).toBe(progress.totalDays)
  })

  it('counts the current day as elapsed, because today’s takings are in the figures', () => {
    const now = new Date('2026-07-05T12:00:00Z')
    const period = resolveReportPeriod('this-month', ZONE, now)

    const progress = periodProgress(period, ZONE, now)

    expect(progress.elapsedDays).toBe(5)
    expect(progress.totalDays).toBe(31)
    expect(progress.isComplete).toBe(false)
  })

  it('does not call a part-finished month complete on its first day', () => {
    const now = new Date('2026-07-01T09:00:00Z')
    const period = resolveReportPeriod('this-month', ZONE, now)

    const progress = periodProgress(period, ZONE, now)

    expect(progress.elapsedDays).toBe(1)
    expect(progress.isComplete).toBe(false)
    expect(progress.isFuture).toBe(false)
  })

  it('does not call the last day of a month complete while it is still running', () => {
    const now = new Date('2026-07-31T12:00:00Z')
    const period = resolveReportPeriod('this-month', ZONE, now)

    const progress = periodProgress(period, ZONE, now)

    // Every day has begun, so nothing is missing from the count -- but the
    // month has not ended, and more can still be taken before midnight.
    expect(progress.elapsedDays).toBe(31)
    expect(progress.isComplete).toBe(false)
  })

  it('treats a window that has not begun as a future period', () => {
    const now = new Date('2026-07-05T12:00:00Z')
    const period = resolveReportPeriod('custom', ZONE, now, {
      from: '2026-09-01',
      to: '2026-09-30',
    })

    const progress = periodProgress(period, ZONE, now)

    expect(progress.isFuture).toBe(true)
    expect(progress.elapsedDays).toBe(0)
    expect(progress.isComplete).toBe(false)
  })

  it('never reports more elapsed days than the window holds', () => {
    const now = new Date('2026-12-31T12:00:00Z')
    const period = resolveReportPeriod('custom', ZONE, now, {
      from: '2026-01-01',
      to: '2026-01-31',
    })

    const progress = periodProgress(period, ZONE, now)

    expect(progress.elapsedDays).toBe(31)
    expect(progress.totalDays).toBe(31)
    expect(progress.isComplete).toBe(true)
  })

  it('reads the boundary in the agency’s zone, not the browser’s', () => {
    // 00:30 on 6 July in Lisbon is still 23:30 on 5 July in New York.
    const now = new Date('2026-07-06T00:30:00+01:00')

    const lisbon = periodProgress(resolveReportPeriod('this-month', ZONE, now), ZONE, now)
    const newYork = periodProgress(
      resolveReportPeriod('this-month', 'America/New_York', now),
      'America/New_York',
      now,
    )

    expect(lisbon.elapsedDays).toBe(6)
    expect(newYork.elapsedDays).toBe(5)
  })
})
