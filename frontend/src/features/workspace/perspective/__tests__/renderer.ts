import * as renderer from '@JoMe92/quickfix-renderer/quickfix_renderer.js'
import { provideGeometry } from '../geometry'

/** Whether the installed renderer knows corners. The tests that need them wait for 0.8. */
export const knowsCorners = 'corners_from_guides' in renderer

/** Starts the real renderer, also for the functions that calculate crops. */
export async function startRenderer() {
  // The types of Node are not part of the web app.
  const { process } = globalThis as unknown as {
    process: {
      cwd: () => string
      getBuiltinModule: (name: string) => { readFileSync: (path: string) => BufferSource }
    }
  }
  const file = 'node_modules/@JoMe92/quickfix-renderer/quickfix_renderer_bg.wasm'
  const module = process.getBuiltinModule('node:fs').readFileSync(`${process.cwd()}/${file}`)
  renderer.initSync({ module })
  provideGeometry(renderer)
  return renderer.QuickFixRenderer.init(undefined)
}
