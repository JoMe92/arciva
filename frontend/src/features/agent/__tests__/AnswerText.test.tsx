import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AnswerText, { partsOf } from '../AnswerText'

const COMMAND = 'fly tokens create org --org personal --expiry 1h'
const TEXT = `Run this:\n\n\`\`\`bash\n${COMMAND}\n\`\`\`\n\nThen paste the token.`

const show = (text = TEXT, working = false) =>
  render(<AnswerText text={text} explains={false} working={working} newest />)

const clipboard = (writeText: (text: string) => Promise<void>) =>
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })

describe('an answer of the assistant', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows commands apart from the text, also while they arrive', () => {
    expect(partsOf(TEXT)).toEqual([
      { command: false, text: 'Run this:' },
      { command: true, text: COMMAND },
      { command: false, text: 'Then paste the token.' },
    ])
    expect(partsOf('Run this:\n```\nfly tok')).toEqual([
      { command: false, text: 'Run this:' },
      { command: true, text: 'fly tok' },
    ])
    expect(partsOf('Only text with ` and ``` in it')).toHaveLength(1)
  })

  it('has no links and no pictures', () => {
    const { container } = show('![x](https://example.com/a.png) [y](https://example.com) <b>z</b>')
    expect(container.querySelector('a, img, b')).toBeNull()
    expect(container).toHaveTextContent('![x](https://example.com/a.png)')
  })

  it('copies a command alone, and the whole answer without marks', async () => {
    const copied = vi.fn(() => Promise.resolve())
    clipboard(copied)
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Copy command' }))
    expect(copied).toHaveBeenLastCalledWith(COMMAND)
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    expect(copied).toHaveBeenLastCalledWith(`Run this:\n\n${COMMAND}\n\nThen paste the token.`)
    expect(await screen.findAllByText('Copied.')).toHaveLength(2)
  })

  it('selects the text where the clipboard is closed', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined })
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Copy command' }))
    expect(await screen.findByText('The text is selected. Copy it from here.')).toBeTruthy()
    expect(window.getSelection()?.toString()).toBe(COMMAND)
  })

  it('offers the whole answer only when it is finished', () => {
    show(TEXT, true)
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull()
  })
})
