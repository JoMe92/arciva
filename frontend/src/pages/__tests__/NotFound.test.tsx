import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import german from '../../locales/de'
import { setTexts, t } from '../../shared/i18n'
import { ThemeProvider } from '../../shared/theme'
import NotFound from '../NotFound'

vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user' }, logout: vi.fn() }),
}))

afterEach(() => {
  vi.unstubAllGlobals()
  setTexts({})
})

describe.each(['en', 'de'])('NotFound (%s)', (language) => {
  it.each([390, 1440])('names the page and leads on at %i px', (width) => {
    vi.stubGlobal('innerWidth', width)
    if (language === 'de') setTexts(german.texts, german.fromServer)
    render(
      <ThemeProvider>
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter initialEntries={['/missing']}>
            <Routes>
              <Route path="/library" element={<p>All photos</p>} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </ThemeProvider>
    )
    const title = screen.getByRole('heading', { level: 1 })
    const message = screen.getByRole('heading', { level: 2 })
    const name = language === 'de' ? 'Seite nicht gefunden' : 'Page not found'
    expect(title).toHaveAccessibleName(name)
    expect(title).toAppearBefore(message)
    expect(message).toHaveAccessibleName(t('This page does not exist'))
    fireEvent.click(screen.getByRole('button', { name: t('Go to the library') }))
    expect(screen.getByText('All photos')).toBeInTheDocument()
  })
})
