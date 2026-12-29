/**
 * Edits belong to the photo as it stands on the server, which can turn it. The file on the phone
 * stays as it is. The same as `turning.py` on the server.
 */

type Edits = Record<string, any>
type Point = [number, number]

const turnPoint = ([x, y]: Point): Point => [1 - y, x]

const turnPoints = (flat: number[]) =>
  flat.flatMap((x, index) => (index % 2 ? [] : turnPoint([x, flat[index + 1]])))

/** A part of a mask or a repair, for a photo turned clockwise. */
function turnPlace(step: Edits): Edits {
  const result = { ...step }
  for (const name of ['from', 'to', 'center']) if (step[name]) result[name] = turnPoint(step[name])
  if (step.strokes)
    result.strokes = step.strokes.map((stroke: Edits) => ({
      ...stroke,
      points: turnPoints(stroke.points),
    }))
  if (step.offset) result.offset = [-step.offset[1], step.offset[0]]
  if (step.type === 'radial') result.angle = ((step.angle ?? 0) + 90) % 180
  if (step.rect) {
    const [x, y, width, height] = step.rect
    result.rect = [Math.min(Math.max(1 - y - height, 0), 1), x, height, width]
  }
  if (step.image) result.quarters = ((step.quarters ?? 0) + 1) % 4
  return result
}

const OTHER: Record<string, string> = { vertical: 'horizontal', horizontal: 'vertical' }

function turnGeometry(geometry: Edits): Edits {
  const { corners, guides } = geometry
  const turned = corners?.map(turnPoint)
  return {
    ...geometry,
    vertical: geometry.horizontal || 0,
    horizontal: 0 - (geometry.vertical || 0),
    flipVertical: Boolean(geometry.flipHorizontal),
    flipHorizontal: Boolean(geometry.flipVertical),
    ...(corners?.length && { corners: [turned[3], ...turned.slice(0, 3)] }),
    ...(guides && {
      guides: {
        ...guides,
        mode: OTHER[guides.mode] ?? guides.mode,
        lines: (guides.lines ?? []).map((line: Edits) => ({
          ...turnPlace(line),
          direction: OTHER[line.direction],
        })),
        aspect: 0 - (guides.aspect || 0),
      },
    }),
  }
}

function turnCrop(crop: Edits): Edits {
  const { aspect_ratio: ratio, rect } = crop
  return {
    ...crop,
    ...(typeof ratio === 'number' && ratio > 0 && { aspect_ratio: 1 / ratio }),
    ...(typeof ratio === 'string' &&
      ratio.includes(':') && { aspect_ratio: ratio.split(':').reverse().join(':') }),
    ...(rect && {
      rect: {
        x: Math.min(Math.max(1 - rect.y - rect.height, 0), 1),
        y: rect.x,
        width: rect.height,
        height: rect.width,
      },
    }),
  }
}

const turnOnce = (edits: Edits): Edits => ({
  ...edits,
  ...(edits.crop && { crop: turnCrop(edits.crop) }),
  ...(edits.geometry && { geometry: turnGeometry(edits.geometry) }),
  ...(edits.retouch && { retouch: edits.retouch.map(turnPlace) }),
  ...(edits.layers && {
    layers: edits.layers.map((layer: Edits) => ({
      ...layer,
      mask: (layer.mask ?? []).map(turnPlace),
    })),
  }),
})

/** Edits of a photo that the server has turned by `turn` quarters, for its file on the phone. */
export function asOnPhone<T extends object | null>(edits: T, turn = 0): T {
  let result = edits as Edits | null
  for (let left = result ? (4 - (turn % 4)) % 4 : 0; left; left -= 1) result = turnOnce(result!)
  return result as T
}
