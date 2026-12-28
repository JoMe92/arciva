import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModelAnswer, ModelRequest } from '../modelWorker'

const server = vi.hoisted(() => ({
  editModelUrl: (name: string) => `/v1/edit-models/${name}`,
  findObjectOnServer: vi.fn(),
  prepareObjectsOnServer: vi.fn(),
  fillOnServer: vi.fn(),
}))
vi.mock('../../../../shared/api/editTools', () => server)
vi.mock('../../layers/photoPixels', () => ({ photoPixels: async () => ({ width: 1, height: 1 }) }))

const workers = vi.hoisted(() => ({
  answer: (() => []) as (request: ModelRequest) => ModelAnswer[],
  started: 0,
  stopped: 0,
}))
vi.mock('../modelWorker?worker', () => ({
  default: class extends EventTarget {
    constructor() {
      super()
      workers.started++
    }
    postMessage(request: ModelRequest) {
      for (const data of workers.answer(request))
        queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', { data })))
    }
    terminate() {
      workers.stopped++
    }
  },
}))

const source = { url: '/photo', assetId: 'a' }
const points = [{ x: 0.5, y: 0.5, keep: true }]
const signal = new AbortController().signal
const found = { scores: [1, 0, 0], masks: [] }

beforeEach(() => {
  vi.resetModules()
  sessionStorage.clear()
  Object.assign(workers, { started: 0, stopped: 0 })
  server.findObjectOnServer.mockReset().mockResolvedValue('from the server')
  server.prepareObjectsOnServer.mockReset().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'gpu', { value: {}, configurable: true })
})
afterEach(() => {
  Reflect.deleteProperty(navigator, 'gpu')
})

describe('findObject', () => {
  it('computes on the device and tells what is loading', async () => {
    workers.answer = ({ id, job, urls }) => {
      expect(job.type).toBe('find')
      expect(urls['vision_encoder_fp16.onnx_data']).toContain('/v1/edit-models/')
      return [
        { id, type: 'loading', done: 0.425 },
        { id, type: 'result', result: found },
      ]
    }
    const report = vi.fn()
    const { findObject } = await import('../objectModels')
    expect(await findObject(source, points, report, signal)).toBe(found)
    expect(report.mock.calls).toEqual([[0.425], [null]])
    expect(server.findObjectOnServer).not.toHaveBeenCalled()
    expect(sessionStorage.length).toBe(0)
  })

  it('asks the server if the device cannot, and does not try again', async () => {
    workers.answer = ({ id }) => [{ id, type: 'error', message: 'No graphics chip' }]
    const { findObject } = await import('../objectModels')
    for (let count = 0; count < 2; count++)
      expect(await findObject(source, points, () => undefined, signal)).toBe('from the server')
    expect([workers.started, workers.stopped]).toEqual([1, 1])
    expect(server.findObjectOnServer).toHaveBeenCalledWith('a', points, signal)
  })

  it('does not start a model that has closed the page before', async () => {
    sessionStorage.setItem('arciva-model-running', 'find')
    const { findObject } = await import('../objectModels')
    expect(await findObject(source, points, () => undefined, signal)).toBe('from the server')
    expect(workers.started).toBe(0)
  })

  it('asks the server without WebGPU', async () => {
    Reflect.deleteProperty(navigator, 'gpu')
    const { findObject } = await import('../objectModels')
    expect(await findObject(source, points, () => undefined, signal)).toBe('from the server')
    expect(workers.started).toBe(0)
  })

  it('loads no model with mobile data, as the server can do it', async () => {
    const mobileData = await import('../../../../shared/mobileData')
    vi.spyOn(mobileData, 'mayCost').mockReturnValue(true)
    const ask = vi.spyOn(mobileData, 'reasonToAsk').mockResolvedValue('metered')
    const { findObject } = await import('../objectModels')
    expect(await findObject(source, points, () => undefined, signal)).toBe('from the server')
    expect(workers.started).toBe(0)
    // On Wi-Fi again.
    ask.mockResolvedValue(null)
    workers.answer = ({ id }) => [{ id, type: 'result', result: found }]
    expect(await findObject(source, points, () => undefined, signal)).toBe(found)
  })
  it('ends the worker when it is cancelled, and works again afterwards', async () => {
    workers.answer = () => []
    const { findObject } = await import('../objectModels')
    const control = new AbortController()
    const finding = findObject(source, points, () => undefined, control.signal)
    await vi.waitFor(() => expect(workers.started).toBe(1))
    control.abort()
    await expect(finding).rejects.toThrow()
    expect(workers.stopped).toBe(1)
    // That was no fault of the device.
    expect(server.findObjectOnServer).not.toHaveBeenCalled()
    expect(sessionStorage.length).toBe(0)
    workers.answer = ({ id }) => [{ id, type: 'result', result: found }]
    expect(await findObject(source, points, () => undefined, signal)).toBe(found)
  })
})

describe('preparing', () => {
  it('looks at the photo on the device, and shows its loading to who taps meanwhile', async () => {
    const jobs: ModelRequest[] = []
    workers.answer = (request) => {
      jobs.push(request)
      const { id } = request
      // The second job waits for the model that the first one loads.
      return id === 1
        ? []
        : [
            { id: 1, type: 'loading', done: 0.5 },
            { id: 1, type: 'result', result: null },
            { id, type: 'result', result: found },
          ]
    }
    const { findObject, prepareFinding } = await import('../objectModels')
    const preparing = prepareFinding(source, signal)
    await vi.waitFor(() => expect(jobs).toHaveLength(1))
    expect(jobs[0].job).toMatchObject({ type: 'find', points: [] })
    const report = vi.fn()
    expect(await findObject(source, points, report, signal)).toBe(found)
    expect(report).toHaveBeenCalledWith(0.5)
    await preparing
    expect(workers.started).toBe(1)
    expect(server.prepareObjectsOnServer).not.toHaveBeenCalled()
  })

  it('leaves it to the server without WebGPU', async () => {
    Reflect.deleteProperty(navigator, 'gpu')
    const { prepareFinding } = await import('../objectModels')
    await prepareFinding(source, signal)
    expect(server.prepareObjectsOnServer).toHaveBeenCalledWith('a', signal)
  })

  it('does not end what somebody waits for when it is no longer needed', async () => {
    const jobs: ModelRequest[] = []
    workers.answer = (request) => {
      jobs.push(request)
      return []
    }
    const { findObject, prepareFilling } = await import('../objectModels')
    const control = new AbortController()
    const preparing = prepareFilling(control.signal).catch(() => 'ended')
    const other = new AbortController()
    const finding = findObject(source, points, () => undefined, other.signal).catch(() => 'ended')
    await vi.waitFor(() => expect(jobs).toHaveLength(2))
    control.abort()
    expect(await preparing).toBe('ended')
    expect(workers.stopped).toBe(0)
    other.abort()
    expect(await finding).toBe('ended')
    expect(workers.stopped).toBe(1)
  })
})
