import { useLayoutEffect, useRef } from 'react'
import { faintSpots } from './faintSpots'

/** Shows dust that is hardly seen. Lies on the photo and is as large. */
export function FaintSpotsView({ image }: { image: ImageData }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.width = image.width
    canvas.height = image.height
    canvas.getContext('2d')?.putImageData(faintSpots(image), 0, 0)
  }, [image])
  return (
    <canvas
      ref={canvasRef}
      data-testid="faint-spots"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  )
}
