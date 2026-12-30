import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Entry } from '../../saving/outbox'
import { Library } from '../library'
import { keptChanges, waitingEntries } from '../outboxRows'
import { FakePhone, idOf } from './fakePhone'

let phone: FakePhone
beforeEach(() => {
  phone = new FakePhone()
})
afterEach(() => phone.remove())

const edit = (n: number, mask = ''): Entry => ({
  kind: 'edits',
  projectId: 'p',
  assetId: idOf(n.toString(16).padStart(8, '0')),
  at: n,
  adjustments: { grain: n, mask },
  base: { adjustments: { grain: 0 }, turn: 1 },
})

it('writes and removes a large selection in batches without crossing project, kind or account', async () => {
  const lib = new Library('server account')
  const other = new Library('server other')
  const box = keptChanges(lib)
  const rows = Array.from({ length: 601 }, (_, i) => edit(i))
  const samePhoto: Entry[] = [
    { ...edit(1), projectId: 'q' },
    { kind: 'marks', projectId: 'p', assetId: rows[1].assetId, at: 2, marks: { rating: 5 } },
  ]
  await keptChanges(other).save([edit(1)], [])
  await box.save(samePhoto, [])
  const write = vi.spyOn(lib, 'write')
  await box.save(rows, [])
  expect(write).toHaveBeenCalledTimes(3)
  for (const [steps] of write.mock.calls) expect(steps.length).toBeLessThanOrEqual(3)
  expect(
    (await waitingEntries(lib)).filter((e) => e.projectId === 'p' && e.kind === 'edits')
  ).toEqual(rows)
  write.mockClear()
  await box.save([], rows)
  expect(write).toHaveBeenCalledTimes(3)
  for (const [steps] of write.mock.calls) expect(steps).toHaveLength(1)
  expect(await waitingEntries(lib)).toEqual(samePhoto)
  expect(await waitingEntries(other)).toEqual([edit(1)])
})

it('checks each local ID and scope again while keeping photos known only to the server', async () => {
  const lib = new Library('server account')
  const rows = [edit(1), edit(2), edit(3), edit(4)]
  const [present, gone, other, remote] = rows
  phone.photo({ id: present.assetId })
  phone.photo({ id: other.assetId, scope: 'server other' })
  for (const row of [present, gone, other]) lib.seen.add(row.assetId)
  const box = keptChanges(lib)
  await box.save(rows, [])
  expect(await waitingEntries(lib)).toEqual([present, remote])
  const newer = { ...present, at: 10 }
  await box.save([newer, remote], [])
  expect(await waitingEntries(lib)).toEqual([remote, newer])
})

it('sends an oversized mask alone and restores all recipes including the ones next to it', async () => {
  const lib = new Library('server account')
  const rows = [edit(1), edit(2, 'x'.repeat(300_000)), edit(3)]
  const write = vi.spyOn(lib, 'write')
  await keptChanges(lib).save(rows, [])
  expect(write).toHaveBeenCalledTimes(3)
  expect(await waitingEntries(lib)).toEqual(rows)
})

it('rolls back browser takeover including earlier batches if a later insert fails', async () => {
  const lib = new Library('server account')
  const box = keptChanges(lib)
  await box.save([edit(1)], [])
  phone.db.exec(`CREATE TRIGGER full BEFORE INSERT ON changes WHEN NEW.at = 301
    BEGIN SELECT RAISE(ABORT, 'full'); END`)
  const updates = Array.from({ length: 301 }, (_, i) => edit(i + 1, 'new'))
  await expect(box.open(updates)).rejects.toThrow('full')
  expect(await waitingEntries(lib)).toEqual([edit(1)])
  phone.db.exec('DROP TRIGGER full')
  await box.open(updates)
  expect(await waitingEntries(lib)).toEqual(updates)
})
