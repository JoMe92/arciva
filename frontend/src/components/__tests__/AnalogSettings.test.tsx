import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import AnalogSettings from '../AnalogSettings'

const tools = vi.hoisted(() => ({
  analogTools: false,
  changeAnalogTools: vi.fn() as undefined | ((on: boolean) => Promise<void>),
}))
vi.mock('../../features/auth/useAnalogTools', () => ({ useAnalogTools: () => tools }))

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AnalogSettings />
    </QueryClientProvider>
  )

it('turns the tools for film on, and says if that failed', async () => {
  tools.changeAnalogTools = vi.fn().mockRejectedValue(new Error('No connection.'))
  show()
  const choice = screen.getByRole('switch', { name: 'Show the tools for film' })
  expect(choice).not.toBeChecked()
  fireEvent.click(choice)
  expect(await screen.findByRole('alert')).toHaveTextContent('No connection.')
  expect(tools.changeAnalogTools).toHaveBeenCalledWith(true)
})

it('offers nothing that the server cannot remember', () => {
  tools.changeAnalogTools = undefined
  expect(show().container).toBeEmptyDOMElement()
})
