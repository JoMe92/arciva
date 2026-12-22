import { expect, it } from 'vitest'
import { captureTime } from '../captureTime'

it('keeps the time of the camera in every time zone', () => {
  for (const takenAt of ['2024-05-01T23:30:00Z', '2024-05-01T23:30:00+00:00']) {
    const date = new Date(captureTime(takenAt)!)
    expect([date.getDate(), date.getHours(), date.getMinutes()]).toEqual([1, 23, 30])
  }
  expect(captureTime(null)).toBeNull()
})
