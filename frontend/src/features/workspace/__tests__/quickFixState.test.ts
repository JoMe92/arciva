import { describe, it, expect } from 'vitest'
import {
  quickFixStateFromApi,
  copyChangedGroups,
  cropEqual,
  createDefaultQuickFixState,
  createLayerLook,
  differsInFineDetail,
  LAYER_GROUPS,
  NEW_POINT_COLOR,
  quickFixStateToPayload,
  hasLook,
  renderedPayload,
  resetQuickFixGroup,
  withFraming,
  withoutLook,
  describeChange,
  describeReset,
  type QuickFixState,
} from '../quickFixState'

describe('quickFixState', () => {
  describe('quickFixStateFromApi (Sanitization)', () => {
    it('should sanitize numeric aspect ratios correctly', () => {
      const payload = {
        crop: { aspect_ratio: 1.5, rotation: 45 },
      }
      const state = quickFixStateFromApi(payload)
      expect(state?.crop.aspectRatio).toBe(1.5)
      expect(state?.crop.rotation).toBe(45)
    })

    it('should sanitize string aspect ratios correctly', () => {
      const payload = {
        crop: { aspect_ratio: '16:9', rotation: 0 },
      }
      const state = quickFixStateFromApi(payload)
      expect(state?.crop.aspectRatio).toBeCloseTo(1.77777777, 5)
    })

    it('should fallback to null for invalid aspect ratios', () => {
      const payload = {
        crop: { aspect_ratio: -1, rotation: 0 },
      }
      const state = quickFixStateFromApi(payload)
      expect(state?.crop.aspectRatio).toBeNull()
    })

    it('should fallback to null for unknown types', () => {
      const payload = {
        crop: { aspect_ratio: { width: 1 }, rotation: 0 },
      }
      const state = quickFixStateFromApi(payload)
      expect(state?.crop.aspectRatio).toBeNull()
    })
  })

  it('keeps the tools for tones and colors through saving and loading, also on a layer', () => {
    const state = createDefaultQuickFixState()
    state.exposure = { ...state.exposure, whites: 0.2, blacks: -0.3, brightness: 0.4 }
    state.levels.red = { black: 0.1, white: 0.9, gamma: 1.4, outBlack: 0.05, outWhite: 0.95 }
    state.curves.luminance = [
      { x: 0, y: 0.1 },
      { x: 1, y: 1 },
    ]
    state.blackWhite = { ...state.blackWhite, enabled: true, blue: -0.6 }
    state.colorGrading.midtones = { hue: 200, saturation: 0.3, luminance: 0.1 }
    state.colorGrading.blending = 0.8
    state.pointColors = [
      { ...NEW_POINT_COLOR, hue: 20, saturation: 0.5, luminance: 0.6, range: 0.4, hueShift: 0.5 },
    ]
    state.detail = { ...state.detail, texture: -0.4, sharpenAmount: 0.5, sharpenMasking: 0.7 }
    const layer = {
      id: 'a',
      name: '',
      enabled: true,
      opacity: 1,
      mask: [],
      look: createLayerLook(),
    }
    for (const group of LAYER_GROUPS) Object.assign(layer.look, { [group]: state[group] })
    state.layers = [layer]
    state.detail = { ...state.detail, defringePurple: 0.5 }
    const payload = quickFixStateToPayload(state)
    expect(quickFixStateFromApi(JSON.parse(JSON.stringify(payload)))).toEqual(state)
    expect(payload.pointColors[0]).toMatchObject({ hueRange: 42, saturationRange: 0.68 })
    expect(payload.layers[0].adjustments.defringe).toBeUndefined()
  })

  it('keeps a black and white mix that is switched off', () => {
    const state = createDefaultQuickFixState()
    expect(quickFixStateToPayload(state)).toBeNull()
    state.blackWhite.green = 0.5
    const payload = quickFixStateToPayload(state)
    expect(payload.blackWhite).toMatchObject({ enabled: false, green: 0.5 })
    expect(quickFixStateFromApi(payload)?.blackWhite).toEqual(state.blackWhite)
  })

  it('leaves out a brightness curve that changes nothing', () => {
    const state = createDefaultQuickFixState()
    state.curves.red = [
      { x: 0, y: 0.1 },
      { x: 1, y: 1 },
    ]
    expect(quickFixStateToPayload(state).curves).not.toHaveProperty('luminance')
  })

  it('keeps the crop frame through saving and loading', () => {
    const state = createDefaultQuickFixState()
    state.crop = {
      rotation: 2,
      aspectRatio: null,
      rect: { x: 0.1, y: 0, width: 0.5, height: 0.6 },
    }
    expect(quickFixStateFromApi(quickFixStateToPayload(state))?.crop).toEqual(state.crop)
  })

  it('ignores a broken crop frame', () => {
    const state = quickFixStateFromApi({ crop: { rect: { x: 0, y: 0, width: 0, height: 3 } } })
    expect(state?.crop.rect).toBeNull()
  })

  it('copies only the changed groups to other photos', () => {
    const before = createDefaultQuickFixState()
    const after = createDefaultQuickFixState()
    after.exposure.exposure = 1
    const target = createDefaultQuickFixState()
    target.crop.aspectRatio = 1
    const result = copyChangedGroups(before, after, target)
    expect(result.exposure.exposure).toBe(1)
    expect(result.crop.aspectRatio).toBe(1)
  })

  describe('cropEqual', () => {
    it('should return true for identical numeric ratios', () => {
      const a = { rotation: 0, aspectRatio: 1.5, rect: null }
      const b = { rotation: 0, aspectRatio: 1.5, rect: null }
      expect(cropEqual(a, b)).toBe(true)
    })

    it('should return true for mathematically close ratios', () => {
      const a = { rotation: 0, aspectRatio: 1.33333, rect: null }
      const b = { rotation: 0, aspectRatio: 1.33334, rect: null }
      expect(cropEqual(a, b)).toBe(true)
    })

    it('should return true for identical null ratios', () => {
      const a = { rotation: 0, aspectRatio: null, rect: null }
      const b = { rotation: 0, aspectRatio: null, rect: null }
      expect(cropEqual(a, b)).toBe(true)
    })

    it('should return false for different ratios', () => {
      const a = { rotation: 0, aspectRatio: 1.5, rect: null }
      const b = { rotation: 0, aspectRatio: 1.6, rect: null }
      expect(cropEqual(a, b)).toBe(false)
    })

    it('should handle small rotation differences', () => {
      const a = { rotation: 10.0001, aspectRatio: null, rect: null }
      const b = { rotation: 10.0002, aspectRatio: null, rect: null }
      expect(cropEqual(a, b)).toBe(true)
    })

    it('should return false for different rotations', () => {
      const a = { rotation: 0, aspectRatio: null, rect: null }
      const b = { rotation: 1, aspectRatio: null, rect: null }
      expect(cropEqual(a, b)).toBe(false)
    })
  })

  describe('camera profile', () => {
    const chrome = () => ({
      ...createDefaultQuickFixState(),
      profile: { id: 'fujifilm-classic-chrome' },
    })

    it('is saved, and loaded again', () => {
      const payload = quickFixStateToPayload(chrome())
      expect(payload).toEqual({ profile: 'fujifilm-classic-chrome' })
      expect(quickFixStateFromApi(payload)).toEqual(chrome())
      expect(quickFixStateToPayload(createDefaultQuickFixState())).toBeNull()
    })

    it('is nothing the browser renders', () => {
      expect(renderedPayload(chrome())).toBeNull()
      const brighter = chrome()
      brighter.exposure.exposure = 1
      expect(renderedPayload(brighter)).not.toHaveProperty('profile')
    })

    it('is an edit that can be compared with the original and reset', () => {
      expect(hasLook(chrome())).toBe(true)
      expect(withoutLook(chrome()).profile.id).toBeNull()
      expect(resetQuickFixGroup(chrome(), 'profile').profile.id).toBeNull()
    })

    it('stays when a look without one is applied, and is part of others', () => {
      const plain = createDefaultQuickFixState()
      expect(withFraming(plain, chrome()).profile.id).toBe('fujifilm-classic-chrome')
      expect(withFraming(chrome(), plain).profile.id).toBe('fujifilm-classic-chrome')
    })
  })
})

describe('the name of a step', () => {
  const changed = (change: (state: ReturnType<typeof createDefaultQuickFixState>) => void) => {
    const state = createDefaultQuickFixState()
    change(state)
    return state
  }
  const plain = createDefaultQuickFixState()

  it('is that of the only tool that changed', () => {
    const name = (change: Parameters<typeof changed>[0]) => describeChange(plain, changed(change))
    expect(name((state) => (state.exposure.brightness = 0.2))).toBe('Exposure')
    expect(name((state) => (state.colorGrading.shadows.hue = 40))).toBe('Color Grading')
    expect(name((state) => (state.blackWhite.red = 0.4))).toBe('Black & White')
    expect(name((state) => (state.vignette.amount = 0.4))).toBe('Vignette')
  })

  it('names no tool if there were several', () => {
    const both = changed((state) => {
      state.exposure.exposure = 1
      state.color.saturation = 1.2
    })
    expect(describeChange(plain, both)).toBe('Quick Fix Adjustment')
  })

  it('is that of the tool, also on a layer', () => {
    const layer = (exposure: number, opacity = 1) =>
      changed((state) => {
        const { exposure: light, color, levels, curves, hsl } = createDefaultQuickFixState()
        const { pointColors, blackWhite, colorGrading, splitToning, detail } = state
        const rest = { color, levels, curves, hsl, pointColors, blackWhite, colorGrading }
        const look = { ...rest, splitToning, detail, exposure: { ...light, exposure } }
        state.layers = [{ id: 'a', name: 'Sky', enabled: true, opacity, look, mask: [] }]
      })
    expect(describeChange(layer(0), layer(1))).toBe('Exposure')
    expect(describeChange(layer(0), layer(0, 0.5))).toBe('Layers')
    expect(describeChange(plain, layer(0))).toBe('Layers')
  })

  it('calls the wheels toning in black and white, as the panel does', () => {
    const gray = (hue: number) =>
      changed((state) => {
        state.blackWhite.enabled = true
        state.colorGrading.shadows.hue = hue
      })
    expect(describeChange(gray(0), gray(40))).toBe('Toning')
    expect(describeReset('colorGrading', gray(40))).toBe('Reset Toning')
  })

  it('says which tool was reset', () => {
    expect(describeReset('exposure', plain)).toBe('Reset Exposure')
    expect(describeReset('colorGrading', plain)).toBe('Reset Color Grading')
    expect(describeReset('retouch', plain)).toBe('Reset Retouch')
  })

  it('knows which changes only all pixels of the photo show', () => {
    const plain = createDefaultQuickFixState()
    const detail = (change: Partial<QuickFixState['detail']>) => ({
      detail: { ...plain.detail, ...change },
    })
    const layer = (change: object) => ({
      layers: [
        {
          id: 'a',
          name: 'Sky',
          enabled: true,
          opacity: 1,
          mask: [],
          look: { ...createLayerLook(), ...change },
        },
      ],
    })
    const differs = (change: Partial<QuickFixState>, before: Partial<QuickFixState> = {}) =>
      differsInFineDetail({ ...plain, ...before }, { ...plain, ...change })
    expect(
      differs({ grain: { amount: 0.4, size: 'medium', profile: 'slide-50', scale: 1.2 } })
    ).toBe(true)
    for (const key of ['sharpenAmount', 'texture', 'clarity', 'denoiseLuminance'] as const)
      expect(differs(detail({ [key]: 0.3 }))).toBe(true)
    expect(differs(layer(detail({ texture: 0.3 })), layer({}))).toBe(true)

    expect(differs({})).toBe(false)
    expect(differs(detail({ dehaze: 0.3 }))).toBe(false)
    const exposure = { exposure: { ...plain.exposure, exposure: 1 } }
    expect(differs(exposure)).toBe(false)
    expect(differs({ ...exposure, ...detail({ texture: 0.3 }) })).toBe(false)
    expect(differs(layer(exposure), layer({}))).toBe(false)
    expect(differs({ vignette: { ...plain.vignette, amount: 0.3 } })).toBe(false)
  })
})
