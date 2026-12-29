import { describe, expect, it } from 'vitest'
import { dateNamer, scaleBelow, scaleOf } from '../dateScale'

const scaleOfDates = (dates: (string | null | undefined)[]) => scaleOf(dates, (date) => date)

describe('the scale of a list', () => {
  it('is the unit below what all photos share', () => {
    expect(scaleOfDates(['2026-08-18T07:02:00', '2026-08-18T20:15:00'])).toBe('time')
    expect(scaleOfDates(['2026-08-31T10:00:00', '2026-08-01T10:00:00'])).toBe('day')
    expect(scaleOfDates(['2026-12-24T10:00:00', '2026-01-02T10:00:00'])).toBe('month')
    expect(scaleOfDates(['2026-01-01T00:10:00', '2025-12-31T23:50:00'])).toBe('monthAndYear')
    expect(scaleOfDates(['2026-08-18T10:00:00', '2019-03-01T10:00:00'])).toBe('monthAndYear')
  })

  it('stops reading photos as soon as the dates span more than a year', () => {
    const dates = ['2026-08-18', '2022-04-03', '2021-01-03']
    const read: number[] = []
    const scale = scaleOf([0, 1, 2], (index) => {
      read.push(index)
      return dates[index]
    })
    expect(scale).toBe('monthAndYear')
    expect(read).toEqual([0, 1])
  })

  it('looks at every photo, as one without a capture date can stand anywhere', () => {
    const day = ['2026-08-18T09:00:00', '2026-08-18T08:00:00']
    expect(scaleOfDates([...day, '2026-09-02T12:00:00', ...day])).toBe('month')
    expect(scaleOfDates([...day, null, undefined, '', 'no date'])).toBe('time')
  })

  it('is the coarsest one without any date', () => {
    expect(scaleOfDates([])).toBe('monthAndYear')
    expect(scaleOfDates([null])).toBe('monthAndYear')
  })

  it('follows what was chosen', () => {
    expect(scaleBelow({})).toBe('monthAndYear')
    expect(scaleBelow({ year: 2026 })).toBe('month')
    expect(scaleBelow({ year: 2026, month: 8 })).toBe('day')
    expect(scaleBelow({ year: 2026, month: 8, day: 18 })).toBe('time')
  })
})

describe('the name of a date', () => {
  const at = '2026-08-18T14:10:00'

  it.each([
    ['monthAndYear', 'August 2026', 'August 2026'],
    ['month', 'August', 'August 2026'],
    ['day', 'Tue 18', '18 August 2026'],
    ['time', '14:10', '18 August 2026, 14:10'],
  ] as const)(
    'is short for %s in English, and complete for a screen reader',
    (scale, label, full) => {
      expect(dateNamer('en-GB')(at, scale)).toEqual({ label, full })
    }
  )

  it.each([
    ['monthAndYear', 'August 2026', 'August 2026'],
    ['month', 'August', 'August 2026'],
    ['day', 'Di., 18.', '18. August 2026'],
    ['time', '14:10', '18. August 2026, 14:10'],
  ] as const)(
    'is short for %s in German, and complete for a screen reader',
    (scale, label, full) => {
      expect(dateNamer('de-DE')(at, scale)).toEqual({ label, full })
    }
  )

  it('keeps two digits early in the day, so that the handle keeps its width', () => {
    expect(dateNamer('en-GB')('2026-08-18T07:05:00', 'time').label).toBe('07:05')
  })

  it('says so when there is no date', () => {
    const unknown = { label: 'Unknown date', full: 'Unknown date' }
    expect(dateNamer('en-GB')(null, 'day')).toEqual(unknown)
    expect(dateNamer('en-GB')('no date', 'time')).toEqual(unknown)
  })
})
