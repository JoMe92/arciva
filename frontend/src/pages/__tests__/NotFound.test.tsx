import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import NotFound from '../NotFound'

vi.mock('../../components/AppNav', () => ({
  AppHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}))

it('says that the page does not exist, and leads on', () => {
  render(
    <MemoryRouter initialEntries={['/nothing-here']}>
      <Routes>
        <Route path="/library" element={<p>All photos</p>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </MemoryRouter>
  )
  expect(screen.getByRole('heading', { name: 'This page does not exist' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Go to the library' }))
  expect(screen.getByText('All photos')).toBeInTheDocument()
})
