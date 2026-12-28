import { vi } from 'vitest'

/** Sliders round their value to a step, as in a browser. jsdom does not. Undo with `restoreAllMocks`. */
export function roundSliders() {
  const { set } = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!
  vi.spyOn(HTMLInputElement.prototype, 'value', 'set').mockImplementation(function (
    this: HTMLInputElement,
    value: string
  ) {
    const [min, step] = [Number(this.min), Number(this.step)]
    const rounded = min + Math.round((Number(value) - min) / step) * step
    set!.call(this, this.type === 'range' ? String(rounded) : value)
  })
}

/** Lets go of a slider: the browser tells the value again, just before the focus is lost. */
export const tellAgain = (slider: Element) =>
  slider.dispatchEvent(new Event('change', { bubbles: true }))
