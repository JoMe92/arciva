import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import LoadFailed from '../../components/LoadFailed'

/* Keeps D174 of docs/design-system/findings.md from coming back. */

const SOURCES = import.meta.glob<string>(['/src/**/*.tsx', '!/src/**/__tests__/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

describe('content that could not be loaded (FB-16)', () => {
  it('says so and can be tried again', () => {
    const retry = vi.fn()
    render(<LoadFailed onRetry={retry}>Could not load the photos.</LoadFailed>)
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load the photos.')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalledOnce()
  })

  it('is not tried twice at once', () => {
    render(
      <LoadFailed onRetry={() => {}} busy>
        Could not load the photos.
      </LoadFailed>
    )
    expect(screen.getByRole('button', { name: 'Try again' })).toBeDisabled()
  })

  it('is LoadFailed everywhere', () => {
    const own = Object.entries(SOURCES)
      .map(([path, text]) => [
        path.replace('/src/', ''),
        text
          .replace(/<LoadFailed\b[\s\S]*?<\/LoadFailed>/g, '')
          .match(/'(Could not load|[^'\n]* could not be loaded)/g)?.length ?? 0,
      ])
      .filter(([, number]) => number)
    expect(Object.fromEntries(own)).toEqual({
      // On the dark ground of a photo: the picture itself is missing.
      'features/color/ChartPhoto.tsx': 1,
      // Without the background of the map, the rest still works.
      'features/hub/components/PlacePicker.tsx': 1,
      'features/hub/components/PlacesMap.tsx': 1,
      // A notice about something that the user has just started.
      'features/workspace/ProjectWorkspace.tsx': 1,
      'features/workspace/modals/SocialMediaExportModal.tsx': 1,
    })
  })
})
