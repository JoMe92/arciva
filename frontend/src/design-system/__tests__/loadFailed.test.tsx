import { act, fireEvent, render, screen } from '@testing-library/react'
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
    expect(screen.getByRole('button', { name: 'Trying again…' })).toBeDisabled()
  })

  it('protects a pending request and allows another attempt after a failure', async () => {
    let reject!: () => void
    const request = new Promise<void>((_, fail) => {
      reject = fail
    })
    const retry = vi.fn().mockReturnValueOnce(request)
    render(<LoadFailed onRetry={retry}>Could not load the photos.</LoadFailed>)
    const button = screen.getByRole('button', { name: 'Try again' })
    fireEvent.click(button)
    expect(button).toBeDisabled()
    expect(button).toHaveTextContent('Trying again…')
    fireEvent.click(button)
    expect(retry).toHaveBeenCalledOnce()
    await act(async () => reject())
    expect(button).toBeEnabled()
    expect(button).toHaveTextContent('Try again')
    fireEvent.click(button)
    expect(retry).toHaveBeenCalledTimes(2)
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
      // Small pictures stand in for them, and the button to load is beside the words.
      'features/phone/MissingPicture.tsx': 1,
      'features/phone/SavingRow.tsx': 2,
      // A notice about something that the user has just started.
      'features/workspace/ProjectWorkspace.tsx': 1,
      'features/workspace/modals/SocialMediaExportModal.tsx': 1,
    })
  })

  it('is not mixed with the error of something that the user has just done', () => {
    const mixed = Object.entries(SOURCES)
      .filter(([, text]) => {
        // What a query calls its error in this file.
        const names = [
          ...(/const \{[^}]*\berror\b[^}]*\} = use(Query|Ai|Backup|Recognition)\b/.test(text)
            ? ['error']
            : []),
          ...[...text.matchAll(/const (\w+) = useQuery\b/g)].map(([, name]) => `${name}\\.error`),
        ]
        return names.some((name) =>
          new RegExp(
            `(\\w\\.error \\?\\? (\\(state \\? null : )?${name}|= ${name} \\?\\? \\w)`
          ).test(text)
        )
      })
      .map(([path]) => path.replace('/src/', ''))
    // Both are about loading, and both are tried again.
    expect(mixed.sort()).toEqual(['pages/ColorProfiles.tsx', 'pages/PhotoMap.tsx'])
  })
})
