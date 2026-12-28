import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PanelBar from '../PanelBar'

describe('PanelBar', () => {
  let resize = () => {}
  let height = 0
  const sizes = (name: 'offsetHeight' | 'clientHeight', value: () => number) =>
    vi.spyOn(HTMLElement.prototype, name, 'get').mockImplementation(value)

  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resize = () => act(callback)
        }
        observe() {}
        disconnect() {}
      }
    )
    sizes('offsetHeight', () => 60)
    sizes('clientHeight', () => height)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  const show = (shown?: boolean) => (
    <div style={{ overflowY: 'auto', paddingBottom: '12px' }} data-testid="panel">
      <PanelBar shown={shown}>Strength</PanelBar>
    </div>
  )

  it('is only fixed if it covers at most a quarter of the panel', () => {
    height = 239
    render(show())
    const [bar, panel] = [screen.getByText('Strength'), screen.getByTestId('panel')]
    resize()
    expect(bar).not.toHaveClass('panel-bar--fixed')
    height = 240
    resize()
    expect(bar).toHaveClass('panel-bar--fixed')
    // Neither the list nor what has the focus shows below or behind it.
    expect(bar.style.bottom).toBe('-12px')
    expect(panel.style.scrollPaddingBottom).toBe('68px')
    height = 200
    resize()
    expect(bar).not.toHaveClass('panel-bar--fixed')
    expect(panel.style.scrollPaddingBottom).toBe('')
  })

  it('says when it is only at the end of the list', () => {
    height = 200
    const onFarAway = vi.fn()
    const bar = (shown: boolean) => (
      <div style={{ overflowY: 'auto' }}>
        <PanelBar shown={shown} onFarAway={onFarAway}>
          Strength
        </PanelBar>
      </div>
    )
    const { rerender, unmount } = render(bar(true))
    resize()
    expect(onFarAway).toHaveBeenLastCalledWith(true)
    rerender(bar(false))
    expect(onFarAway).toHaveBeenLastCalledWith(false)
    rerender(bar(true))
    height = 900
    resize()
    expect(onFarAway).toHaveBeenLastCalledWith(false)
    height = 200
    resize()
    unmount()
    expect(onFarAway).toHaveBeenLastCalledWith(false)
  })

  it('keeps its place while there is nothing to show', () => {
    height = 900
    render(show(false))
    resize()
    expect(screen.getByText('Strength')).toHaveClass('invisible')
    expect(screen.getByText('Strength')).not.toHaveClass('panel-bar--fixed')
  })
})
