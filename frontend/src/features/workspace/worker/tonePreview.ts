import type { QuickFixAdjustments } from './client'

/** These steps treat each channel independently. Let Chroma Lab calculate all 256
 * possible values and use the graphics chip only to apply the table to the photo. */
export function separateChannels(edits: QuickFixAdjustments) {
  const keys = Object.keys(edits)
  return (
    keys.length > 0 &&
    keys.every((key) => ['exposure', 'levels', 'color', 'curves'].includes(key)) &&
    !edits.color?.saturation &&
    !edits.color?.vibrance &&
    !edits.curves?.luminance
  )
}

const ramp = new Uint8Array(256 * 4).map((_, i) => (i % 4 === 3 ? 255 : i >> 2))

const vertex = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`
const fragment = `#version 300 es
precision highp float;
uniform highp usampler2D photo;
uniform highp usampler2D tones;
out vec4 result;
void main() {
  ivec4 c = ivec4(texelFetch(photo, ivec2(gl_FragCoord.xy), 0));
  result = vec4(texelFetch(tones, ivec2(c.r, 0), 0).r,
                texelFetch(tones, ivec2(c.g, 0), 0).g,
                texelFetch(tones, ivec2(c.b, 0), 0).b, uint(c.a)) / 255.0;
}`

function makeProgram() {
  const canvas = new OffscreenCanvas(1, 1)
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    depth: false,
    premultipliedAlpha: false,
    failIfMajorPerformanceCaveat: true,
  })
  const program = gl?.createProgram()
  if (!gl || !program) return
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)
    if (!shader) return
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
  gl.useProgram(program)
  gl.disable(gl.DITHER)
  for (const [unit, name] of ['photo', 'tones'].entries()) {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.uniform1i(gl.getUniformLocation(program, name), unit)
  }
  let previous: Uint8Array | undefined
  return (data: Uint8Array, width: number, height: number, table: Uint8Array) => {
    if (previous !== data) {
      canvas.width = width
      canvas.height = height
      gl.viewport(0, 0, width, height)
      gl.activeTexture(gl.TEXTURE0)
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8UI,
        width,
        height,
        0,
        gl.RGBA_INTEGER,
        gl.UNSIGNED_BYTE,
        data
      )
      previous = data
    }
    gl.activeTexture(gl.TEXTURE1)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8UI, 256, 1, 0, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, table)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    const result = new Uint8Array(data.length)
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, result)
    return gl.isContextLost() || gl.getError() !== gl.NO_ERROR ? null : result
  }
}

/** Some phones spend more time reading back pixels than they save rendering.
 * Try only after a slow draft, compare a real frame, and include the readback in the time. */
export class TonePreview {
  private draw?: ReturnType<typeof makeProgram>
  private state: 'measure' | 'compare' | 'use' | 'stop' = 'measure'
  constructor(private create = makeProgram) {}

  async render(
    data: Uint8Array,
    width: number,
    height: number,
    cpu: (pixels: Uint8Array, width: number, height: number) => Promise<Uint8Array>
  ) {
    if (this.state === 'stop') return cpu(data, width, height)
    if (this.state === 'measure') {
      const start = performance.now()
      const frame = await cpu(data, width, height)
      if (performance.now() - start > 12) this.state = 'compare'
      return frame
    }
    let result: Uint8Array | null = null
    let time = 0
    try {
      this.draw ??= this.create()
      if (this.draw) {
        const start = performance.now()
        result = this.draw(data, width, height, await cpu(ramp, 256, 1))
        time = performance.now() - start
      }
    } catch {
      // A WebView may deny a context, or reclaim it for the gallery.
    }
    if (result && this.state === 'use') return result
    const start = performance.now()
    const frame = await cpu(data, width, height)
    if (
      result &&
      time < performance.now() - start &&
      result.length === frame.length &&
      frame.every((value, i) => value === result![i])
    ) {
      this.state = 'use'
    } else {
      this.draw = undefined
      this.state = 'stop'
    }
    return frame
  }
}
