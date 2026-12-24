import { beforeEach, expect, it } from 'vitest'
import { forgetVisits, lastVisit, rememberVisit } from '../lastVisit'

beforeEach(() => window.localStorage.clear())

it('remembers each project until the user logs out', () => {
  rememberVisit('a', { view: 'detail', photoId: '1' })
  rememberVisit('b', { view: 'grid', photoId: null })
  rememberVisit('a', { view: 'detail', photoId: '2' })
  expect(lastVisit('a')).toEqual({ view: 'detail', photoId: '2' })
  expect(lastVisit('c')).toBeUndefined()
  forgetVisits()
  expect(lastVisit('a')).toBeUndefined()
})

it('forgets projects that were not opened for long', () => {
  for (let index = 0; index < 60; index += 1)
    rememberVisit(String(index), { view: 'grid', photoId: null })
  expect(lastVisit('0')).toBeUndefined()
  expect(lastVisit('59')).toBeDefined()
})

it('does without damaged data', () => {
  window.localStorage.setItem('workspace-last-visits', '{')
  expect(lastVisit('a')).toBeUndefined()
})
