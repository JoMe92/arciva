import { useLayoutEffect, useState, type RefObject } from 'react'

/* At 100 %, one pixel of the photo is exactly one pixel of the screen (PHOTO-11). */

/** One step of the buttons, keys or mouse wheel on an open photo. */
export const PHOTO_ZOOM_STEP = 1.2

type Point = { x: number; y: number }
type Size = { width: number; height: number }
type Box = Size & { left: number; top: number }

const density = () => window.devicePixelRatio || 1

/** Moves a place to the next whole pixel of the screen. `origin` is where it is counted from. */
export const onPixel = (value: number, origin = 0) =>
  Math.round((value + origin) * density()) / density() - origin

/** A zoom so close to 100 % that it is shown as such is exactly that. */
export const snappedZoom = (zoom: number, realZoom: number | null) =>
  realZoom && Math.abs(zoom / realZoom - 1) < 0.005 ? realZoom : zoom

/** The shape of all pixels, unless what is shown has clearly another one. A preview is rounded. */
export const exactRatio = (shown: number, whole: Size | null | undefined) => {
  const ratio = whole && whole.height ? whole.width / whole.height : 0
  return ratio && Math.abs(shown / ratio - 1) < 0.004 ? ratio : shown
}

/** Where a part of a photo lies. Its own pixels are not stretched if they fit. */
export function boxOfPart(
  part: { x: number; y: number; width: number; height: number; pixels: Size },
  photo: Box,
  origin: Point
): Box & { imageRendering?: 'pixelated' } {
  const box = {
    left: photo.left + part.x * photo.width,
    top: photo.top + part.y * photo.height,
    width: part.width * photo.width,
    height: part.height * photo.height,
  }
  const own = {
    width: part.pixels.width / density(),
    height: part.pixels.height / density(),
  }
  const fits = (a: number, b: number) => Math.abs(a - b) * density() < 1
  if (!fits(own.width, box.width) || !fits(own.height, box.height)) return box
  return {
    left: onPixel(box.left, origin.x),
    top: onPixel(box.top, origin.y),
    ...own,
    // Browsers round lengths to 1/64, so at 1.5 pixels per point 1691 of them become 1690.99.
    // They would mix all pixels for that.
    imageRendering: 'pixelated',
  }
}

/** Pass null while the photo needs no pixel alignment, to avoid measuring layout. */
export function useOrigin(ref: RefObject<HTMLElement | null> | null): Point {
  const [origin, setOrigin] = useState<Point>({ x: 0, y: 0 })
  // After each render, because other elements move it without changing its size.
  useLayoutEffect(() => {
    const box = ref?.current?.getBoundingClientRect()
    if (!box) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- before the screen shows it
    setOrigin((prev) =>
      prev.x === box.left && prev.y === box.top ? prev : { x: box.left, y: box.top }
    )
  })
  return origin
}
