import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModelAnswer, ModelRequest } from '../modelWorker'

const server = vi.hoisted(() => ({
  editModelUrl: (name: string) => `/v1/edit-models/${name}`,
  findObjectOnServer: vi.fn(),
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
const found = { scores: [1, 0, 0], masks: [] }

beforeEach(() => {
  vi.resetModules()
  sessionStorage.clear()
  Object.assign(workers, { started: 0, stopped: 0 })
  server.findObjectOnServer.mockReset().mockResolvedValue('from the server')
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
    expect(await findObject(source, points, report)).toBe(found)
    expect(report.mock.calls).toEqual([['Loading the model, 42%'], [null]])
    expect(server.findObjectOnServer).not.toHaveBeenCalled()
    expect(sessionStorage.length).toBe(0)
  })

  it('asks the server if the device cannot, and does not try again', async () => {
    workers.answer = ({ id }) => [{ id, type: 'error', message: 'No graphics chip' }]
    const { findObject } = await import('../objectModels')
    for (let count = 0; count < 2; count++)
      expect(await findObject(source, points, () => undefined)).toBe('from the server')
    expect([workers.started, workers.stopped]).toEqual([1, 1])
    expect(server.findObjectOnServer).toHaveBeenCalledWith('a', points)
  })

  it('does not start a model that has closed the page before', async () => {
    sessionStorage.setItem('arciva-model-running', 'find')
    const { findObject } = await import('../objectModels')
    expect(await findObject(source, points, () => undefined)).toBe('from the server')
    expect(workers.started).toBe(0)
  })

  it('asks the server without WebGPU', async () => {
    Reflect.deleteProperty(navigator, 'gpu')
    const { findObject } = await import('../objectModels')
    expect(await findObject(source, points, () => undefined)).toBe('from the server')
    expect(workers.started).toBe(0)
  })

  it('loads no model with mobile data, as the server can do it', async () => {
    const mobileData = await import('../../../../shared/mobileData')
    vi.spyOn(mobileData, 'mayCost').mockReturnValue(true)
    const ask = vi.spyOn(mobileData, 'reasonToAsk').mockResolvedValue('metered')
    const { findObject } = await import('../objectModels')
    expect(await findObject(source, points, () => undefined)).toBe('from the server')
    expect(workers.started).toBe(0)
    // On Wi-Fi again.
    ask.mockResolvedValue(null)
    workers.answer = ({ id }) => [{ id, type: 'result', result: found }]
    expect(await findObject(source, points, () => undefined)).toBe(found)
  })
})
