import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import ReadingFiles from '../components/ReadingFiles'

const [css] = Object.values(
  import.meta.glob<string>('/src/design-system/components.css', {
    query: '?raw',
    import: 'default',
    eager: true,
  })
)

/** Whether the second one comes after the first one. */
const follows = (first: Element, second: Element) =>
  Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING)

it('says what happens first, then shows the bar, and the numbers below it', () => {
  render(<ReadingFiles reading={{ by: 'page', found: 7407, folder: '2022/11' }} />)
  const title = screen.getByRole('heading', { name: 'Reading the folder…' })
  const bar = screen.getByRole('progressbar')
  const number = screen.getByText('7,407 files found')
  expect(follows(title, bar)).toBe(true)
  expect(follows(bar, number)).toBe(true)
  expect(title).toHaveClass('text-headline')
  // Smaller than what it is about, in the same line as the folder.
  expect(number.parentElement).toHaveClass('text-caption')
  expect(number.parentElement).toContainElement(screen.getByText('2022/11'))
})

it('does not look half done with reduced motion', () => {
  const rule = css.slice(css.indexOf('@keyframes progress-unknown'))
  const still = rule.slice(rule.indexOf('prefers-reduced-motion'), rule.indexOf('animation: none'))
  expect(still).toContain('width: 100%')
  expect(still).toContain('repeating-linear-gradient')
})
