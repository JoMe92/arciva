import { expect, it } from 'vitest'
import { addSample, secondsLeft, timeLabel } from '../timeLeft'

const measure = (...samples: [number, number][]) =>
  samples.reduce(
    (all, [seconds, left]) => addSample(all, { at: 1000 * seconds, left }),
    [] as ReturnType<typeof addSample>
  )

it('tells the rest from the pace', () => {
  expect(secondsLeft(measure([1, 500], [21, 490]))).toBe(980)
})

it('stays silent until it has measured long enough', () => {
  expect(secondsLeft(measure([1, 500], [7, 497]))).toBeNull()
  expect(secondsLeft(measure([1, 500], [31, 500]))).toBeNull()
})

it('measures again when more photos arrive', () => {
  expect(measure([1, 10], [21, 5], [24, 50])).toEqual([{ at: 24_000, left: 50 }])
})

it('forgets the pace of earlier photos', () => {
  expect(measure([1, 100], [100, 90], [200, 40])).toHaveLength(2)
})

it('says it in words that do not pretend to be exact', () => {
  expect(timeLabel(40)).toBe('less than a minute left')
  expect(timeLabel(61)).toBe('about 2 minutes left')
  expect(timeLabel(33 * 60)).toBe('about 35 minutes left')
  expect(timeLabel(150 * 60)).toBe('about 3 hours left')
})
