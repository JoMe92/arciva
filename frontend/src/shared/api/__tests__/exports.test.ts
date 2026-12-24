import { afterEach, describe, expect, it, vi } from 'vitest'
import { exportAsImages, exportSelectedPhotos, type ExportPhotosPayload } from '../exports'

const payload: ExportPhotosPayload = {
  projectId: 'project',
  photoIds: ['a', 'b', 'c'],
  outputFormat: 'JPEG',
  rawHandling: 'developed',
  sizeMode: 'original',
  longEdge: 2048,
  jpegQuality: 90,
  contactSheetEnabled: false,
  contactSheetFormat: 'PDF',
  includeLocation: false,
  includeEdits: true,
  namePattern: ' {date}-{number} ',
  sharpening: 'low',
  watermark: { text: '', place: 'center', size: 0.5, opacity: 1, tone: 'dark' },
  maxFileKb: 300,
}

describe('exports', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('returns single images in the order of the photos', async () => {
    vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const id = JSON.parse(String(init.body)).photo_ids[0]
        // The first photo takes longest.
        if (id === 'a') await new Promise((resolve) => setTimeout(resolve, 30))
        return Response.json({ id, status: 'queued', total_photos: 1 })
      }
      const id = input.match(/export-jobs\/(\w)/)![1]
      if (input.endsWith('/download')) return new Response(id)
      return Response.json({
        id,
        status: 'completed',
        artifact_filename: `${id}.jpg`,
        download_url: `/v1/export-jobs/${id}/download`,
      })
    })
    const onProgress = vi.fn()
    const images = await exportAsImages(payload, { onProgress })
    expect(images.map((image) => image.name)).toEqual(['a.jpg', 'b.jpg', 'c.jpg'])
    expect(onProgress).toHaveBeenLastCalledWith({ completed: 3, total: 3 })
  })

  it('sends the finish and numbers photos that are exported one by one', async () => {
    const sent: { photo_ids: string[]; settings: Record<string, unknown> }[] = []
    vi.stubGlobal('fetch', async (_: string, init?: RequestInit) => {
      if (init?.method !== 'POST') return new Response('x')
      sent.push(JSON.parse(String(init.body)))
      return Response.json({ id: 'job', status: 'completed', download_url: '/file' })
    })
    await exportAsImages(payload)
    expect(sent.map(({ settings }) => settings.first_number).sort()).toEqual([1, 2, 3])
    expect(sent[0].settings).toMatchObject({
      name_pattern: '{date}-{number}',
      sharpening: 'low',
      max_file_kb: 300,
    })
    expect(sent[0].settings).not.toHaveProperty('watermark')

    const watermark = { ...payload.watermark, text: '© Ada' }
    await exportSelectedPhotos({ ...payload, outputFormat: 'PNG', watermark })
    expect(sent[3].settings).toMatchObject({ watermark })
    expect(sent[3].settings).not.toHaveProperty('max_file_kb')
  })

  it('stops the other photo and reports nothing more after a failure', async () => {
    const cancelled: string[] = []
    vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
      const id = input.match(/export-jobs\/(\w)/)?.[1]
      if (input.endsWith(':cancel')) cancelled.push(id!)
      if (!id) {
        const photo = JSON.parse(String(init?.body)).photo_ids[0]
        return Response.json({ id: photo, status: 'queued', total_photos: 1 })
      }
      if (id === 'a') await new Promise((resolve) => setTimeout(resolve, 20))
      return Response.json({ id, status: id === 'a' ? 'failed' : 'running', error_message: 'No' })
    })
    const onProgress = vi.fn()
    await expect(exportAsImages(payload, { onProgress })).rejects.toThrow('No')
    const reports = onProgress.mock.calls.length
    await vi.waitFor(() => expect(cancelled).toEqual(['b']))
    expect(onProgress).toHaveBeenCalledTimes(reports)
  })

  it('exports the other photos when one cannot be read', async () => {
    const answer = (broken: string[]) =>
      vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
        if (input.endsWith('/file')) return new Response('image')
        const id = JSON.parse(String(init!.body)).photo_ids[0]
        return Response.json(
          broken.includes(id)
            ? { id, status: 'failed', error_message: 'Unreadable', skipped: [`${id}.jpg`] }
            : { id, status: 'completed', artifact_filename: `${id}.jpg`, download_url: '/file' }
        )
      })
    const onSkipped = vi.fn()
    answer(['b'])
    const images = await exportAsImages(payload, { onSkipped })
    expect(images.map(({ name }) => name)).toEqual(['a.jpg', 'c.jpg'])
    expect(onSkipped).toHaveBeenCalledWith(['b.jpg'])

    answer(['a', 'b', 'c'])
    await expect(exportAsImages(payload)).rejects.toThrow('Unreadable')
  })

  it('gives photos with the same name names of their own', async () => {
    vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
      if (input.endsWith('/file')) return new Response('image')
      const id = init?.method === 'POST' ? JSON.parse(String(init.body)).photo_ids[0] : ''
      return Response.json({
        status: 'completed',
        artifact_filename: id === 'c' ? 'img_1.jpg' : 'IMG_1.jpg',
        download_url: '/file',
      })
    })
    const images = await exportAsImages(payload)
    expect(images.map((image) => image.name)).toEqual(['IMG_1.jpg', 'IMG_1-1.jpg', 'img_1-2.jpg'])
  })

  it('asks for news instead of the same state', async () => {
    const asked: string[] = []
    vi.stubGlobal('fetch', async (input: string) => {
      asked.push(input.split('/').at(-1)!)
      const files = asked.length - 1
      return Response.json({
        id: 'job',
        status: files === 2 ? 'completed' : 'running',
        exported_files: files,
        progress: files * 40,
        total_photos: 2,
        download_url: '/file',
      })
    })
    await exportSelectedPhotos(payload)
    expect(asked).toEqual([
      'export-jobs',
      'job?known_files=0&known_progress=0',
      'job?known_files=1&known_progress=40',
    ])
  })

  it('tells the server when it is cancelled', async () => {
    const urls: string[] = []
    const controller = new AbortController()
    vi.stubGlobal('fetch', async (input: string) => {
      urls.push(input)
      if (urls.length === 2) controller.abort()
      return Response.json({ id: 'job', status: 'running', total_photos: 3 })
    })
    await expect(
      exportSelectedPhotos(payload, { signal: controller.signal })
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(urls.at(-1)).toMatch(/\/v1\/export-jobs\/job:cancel$/)
  })
})
