import { QueryClient } from '@tanstack/react-query'
import { expect, it } from 'vitest'
import { openOutbox, queueEdits, waitingEdits } from '../../../shared/saving/outbox'
import { ProjectEdits } from '../edits/projectEdits'
import { keepProjectList, leftProjectList } from '../leftProjects'
import type { Photo } from '../types'

it('bounds large lists while keeping the open and previous project and pending work', async () => {
  const client = new QueryClient()
  const visit = (id: string, size: number) =>
    keepProjectList(client, id, {
      photos: { current: Array<Photo>(size) },
      order: { current: 'newest' },
      edits: { current: new ProjectEdits() },
    })
  await openOutbox('lists')
  try {
    visit('waiting', 1)
    queueEdits('waiting', { a: { grain: 1 } })
    for (let i = 0; i < 10; i++) visit(String(i), 50000)
    expect(leftProjectList(client, 'waiting')).not.toBeNull()
    expect(waitingEdits('waiting', 'a')).toEqual({ grain: 1 })
    expect(leftProjectList(client, '7')).toBeNull()
    expect(leftProjectList(client, '8')).not.toBeNull()
    expect(leftProjectList(client, '9')).not.toBeNull()
  } finally {
    await openOutbox(null)
    client.clear()
    localStorage.clear()
  }
})
