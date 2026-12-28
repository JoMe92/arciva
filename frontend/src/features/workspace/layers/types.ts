import type {
  PointColor,
  QuickFixBlackWhiteState,
  QuickFixColorGradingState,
  QuickFixColorState,
  QuickFixCurvesState,
  QuickFixDetailState,
  QuickFixExposureState,
  QuickFixHslState,
  QuickFixLevelsState,
  QuickFixSplitToningState,
} from '../quickFixState'

/** Fractions of width and height of the photo before geometry and crop. */
export type Position = [number, number]

/** A line of a round brush. Lengths are fractions of the long edge of the photo. */
export type Stroke = {
  /** `x, y, x, y, …` */
  points: number[]
  radius: number
  /** From 0 (soft) to 1 (sharp). */
  hardness: number
  opacity: number
  /** Takes away what earlier strokes painted. */
  erase: boolean
}

type Combined = { op?: 'add' | 'subtract' | 'intersect'; invert?: boolean }
/** Everything before `from`, nothing after `to`. */
export type LinearMask = Combined & { type: 'linear'; from: Position; to: Position }
export type RadialMask = Combined & {
  type: 'radial'
  center: Position
  radius: [number, number]
  /** Degrees, clockwise. */
  angle: number
  feather: number
}
export type BrushMask = Combined & { type: 'brush'; strokes: Stroke[] }
/** The brightness of a stored image of the whole photo. */
export type ImageMask = Combined & {
  type: 'image'
  image: string
  quarters: number
  feather: number
}
export type LumaMask = Combined & { type: 'luma'; min: number; max: number; feather: number }
export type ColorMask = Combined & {
  type: 'color'
  color: [number, number, number]
  tolerance: number
  feather: number
}
export type MaskPart = LinearMask | RadialMask | BrushMask | ImageMask | LumaMask | ColorMask
export type MaskType = MaskPart['type']

/** The adjustments a layer can have. */
export type LayerLook = {
  exposure: QuickFixExposureState
  color: QuickFixColorState
  levels: QuickFixLevelsState
  curves: QuickFixCurvesState
  hsl: QuickFixHslState
  pointColors: PointColor[]
  blackWhite: QuickFixBlackWhiteState
  colorGrading: QuickFixColorGradingState
  splitToning: QuickFixSplitToningState
  detail: QuickFixDetailState
}

export type Layer = {
  id: string
  name: string
  enabled: boolean
  opacity: number
  look: LayerLook
  /** Without any part, the layer changes the whole photo. */
  mask: MaskPart[]
  /** What it was made from: a template, or the look of the photo. */
  preset?: string
}

export type Repair = {
  type: 'clone' | 'heal'
  strokes: Stroke[]
  /** From the place to its source. */
  offset: Position
  opacity: number
  /** It covers dust that was found, and not a place that the user painted. */
  dust?: true
}
/** A stored image instead of a part of the photo. */
export type Patch = {
  type: 'patch'
  image: string
  rect: [number, number, number, number]
  quarters: number
  opacity: number
}
export type RetouchStep = Repair | Patch
