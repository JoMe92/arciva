import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computeLayout, getLayout, useCompactLayout, widthAtDefaultFont } from '../useCompactLayout'

describe('computeLayout', () => {
  it.each([
    ['phone portrait', 390, 844, true, false],
    ['phone landscape', 844, 390, true, true],
    ['large phone landscape', 1100, 430, true, true],
    ['tablet portrait', 820, 1180, true, false],
    ['tablet landscape', 1180, 820, false, false],
    ['first desktop size', 1024, 500, false, false],
    ['desktop', 1440, 900, false, false],
  ])('%s', (_name, width, height, compact, short) => {
    expect(computeLayout(width, height)).toEqual({ compact, short })
  })

  it('measures the remaining space for header controls in the same units as the page (LAY-1)', () => {
    expect(widthAtDefaultFont(1600, 20)).toBe(1280)
    expect(widthAtDefaultFont(1600 - 320, 20)).toBe(1024)
  })

  it('has less room if the letters are larger, as the styles have it too (LAY-14)', () => {
    expect(computeLayout(1440, 900, 32)).toEqual({ compact: true, short: false })
    expect(computeLayout(1440, 900, 20).compact).toBe(false)
    const styles = Object.values(
      import.meta.glob<string>(['../../../index.css', '../../../design-system/*.css'], {
        eager: true,
        query: '?raw',
        import: 'default',
      })
    ).join('\n')
    expect(styles).toContain('(min-width: 64rem)')
    // A width in px would not change with the letters.
    expect(styles.match(/@media[^{]*width: \d+px/g)).toBeNull()
  })
})

describe('changing the browser font while the page is open (LAY-1, LAY-14)', () => {
  afterEach(() => {
    document.documentElement.style.fontSize = ''
    vi.unstubAllGlobals()
  })

  it('switches both ways without a window resize and keeps the new size through rotation', () => {
    vi.stubGlobal('innerWidth', 1440)
    vi.stubGlobal('innerHeight', 900)
    document.documentElement.style.fontSize = '16px'
    let resized = () => {}
    const disconnect = vi.fn()
    const observe = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback
        }
        observe = observe
        disconnect = disconnect
      }
    )
    const first = renderHook(useCompactLayout)
    const second = renderHook(useCompactLayout)
    const desktop = first.result.current
    expect(desktop).toEqual({ compact: false, short: false })
    document.documentElement.style.fontSize = '32px'
    act(resized)
    expect(first.result.current).toEqual({ compact: true, short: false })
    expect(second.result.current).toBe(getLayout())
    expect(observe).toHaveBeenCalledTimes(1)
    const measured = observe.mock.calls[0][0]
    expect(measured.style.width).toBe('1rem')
    first.unmount()
    expect(disconnect).not.toHaveBeenCalled()

    vi.stubGlobal('innerWidth', 844)
    vi.stubGlobal('innerHeight', 390)
    act(() => {
      window.dispatchEvent(new Event('orientationchange'))
    })
    expect(second.result.current).toEqual({ compact: true, short: true })
    vi.stubGlobal('innerWidth', 1440)
    vi.stubGlobal('innerHeight', 900)
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(second.result.current).toEqual({ compact: true, short: false })
    document.documentElement.style.fontSize = '16px'
    act(resized)
    expect(second.result.current).toBe(desktop)
    second.unmount()
    expect(disconnect).toHaveBeenCalledOnce()
    expect(measured).not.toBeInTheDocument()
  })
})
