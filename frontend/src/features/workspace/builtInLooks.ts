import { createDefaultQuickFixState, type QuickFixState } from './quickFixState'

function look(edit: (state: QuickFixState) => void): QuickFixState {
  const state = createDefaultQuickFixState()
  edit(state)
  return state
}

// The renderer adds saturation instead of scaling it, so small values go a long way.
export const BUILT_IN_LOOKS: { name: string; state: QuickFixState }[] = [
  {
    name: 'Vivid',
    state: look((state) => {
      state.exposure.contrast = 1.15
      state.detail.clarity = 0.15
      for (const range of Object.values(state.hsl)) range.saturation = 0.04
    }),
  },
  {
    name: 'Warm',
    state: look((state) => {
      state.color.temperature = 0.25
      state.exposure.shadows = 0.1
    }),
  },
  {
    name: 'Faded',
    state: look((state) => {
      state.exposure.contrast = 0.85
      state.exposure.shadows = 0.2
      state.grain.amount = 0.15
      for (const range of Object.values(state.hsl)) range.saturation = -0.05
    }),
  },
  {
    name: 'Mono',
    state: look((state) => {
      state.exposure.contrast = 1.1
      for (const range of Object.values(state.hsl)) range.saturation = -1
    }),
  },
]
