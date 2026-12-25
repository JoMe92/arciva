import { useLayoutEffect } from 'react'
import { render } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { NEWER_ANSWER } from '../../api/early'
import { useNewerAnswer } from '../useNewerAnswer'

function Listener({ reload }: { reload: () => void }) {
  useNewerAnswer('/auth/me', reload)
  return null
}

/** The server answers in the moment in which the page has changed. */
function Page({ reload, answers }: { reload: () => void; answers: boolean }) {
  useLayoutEffect(() => {
    if (answers) window.dispatchEvent(new CustomEvent(NEWER_ANSWER, { detail: '/auth/me' }))
  }, [answers])
  return <Listener reload={reload} />
}

it('knows what the page shows, however soon the answer comes', () => {
  const before = vi.fn()
  const now = vi.fn()
  const { rerender } = render(<Page reload={before} answers={false} />)
  rerender(<Page reload={now} answers />)
  expect(before).not.toHaveBeenCalled()
  expect(now).toHaveBeenCalledOnce()
})
