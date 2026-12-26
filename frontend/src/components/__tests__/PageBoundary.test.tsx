import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import PageBoundary from '../PageBoundary'

const Broken = (): never => {
  throw new Error('A mistake')
}

afterEach(() => vi.restoreAllMocks())

it('says that a page failed, and still leads to the others', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  render(
    <MemoryRouter initialEntries={['/map']}>
      <PageBoundary>
        <Routes>
          <Route path="/map" element={<Broken />} />
          <Route path="/" element={<p>All projects</p>} />
        </Routes>
      </PageBoundary>
    </MemoryRouter>
  )
  expect(screen.getByRole('alert')).toHaveTextContent('This page could not be shown')
  expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Go to the projects' }))
  expect(screen.getByText('All projects')).toBeInTheDocument()
})
