import { createDefaultQuickFixState, type QuickFixState } from './quickFixState'

function look(edit: (state: QuickFixState) => void): QuickFixState {
  const state = createDefaultQuickFixState()
  edit(state)
  return state
}

export const BUILT_IN_LOOKS: { name: string; state: QuickFixState }[] = [
  {
    name: 'Vivid',
    state: look((state) => {
      state.exposure.contrast = 1.15
      state.detail.clarity = 0.15
      state.color.vibrance = 0.3
      state.color.saturation = 0.05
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
      state.color.saturation = -0.25
    }),
  },
  {
    name: 'Mono',
    state: look((state) => {
      state.exposure.contrast = 1.1
      state.color.saturation = -1
    }),
  },
]
