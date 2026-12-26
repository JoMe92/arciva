import { describe, expect, it, vi } from 'vitest'
import { activeFilters } from '../activeFilters'
import type { WorkspaceFilterControls } from '../types'

const controls = (changes: Partial<WorkspaceFilterControls> = {}, finder = {}) =>
  ({
    minStars: 0,
    setMinStars: vi.fn(),
    filterColor: 'Any',
    setFilterColor: vi.fn(),
    showJPEG: true,
    setShowJPEG: vi.fn(),
    showRAW: true,
    setShowRAW: vi.fn(),
    showVideos: true,
    setShowVideos: vi.fn(),
    showExports: true,
    setShowExports: vi.fn(),
    source: undefined,
    setSource: vi.fn(),
    hasPhonePhotos: false,
    onlyPicked: false,
    setOnlyPicked: vi.fn(),
    hideRejected: true,
    setHideRejected: vi.fn(),
    dateFilterActive: false,
    selectedDateLabel: null,
    clearDateFilter: vi.fn(),
    resultCount: 0,
    finder: {
      search: ' ',
      setSearch: vi.fn(),
      camera: '',
      setCamera: vi.fn(),
      lens: '',
      setLens: vi.fn(),
      ...finder,
    },
    ...changes,
  }) as WorkspaceFilterControls

describe('activeFilters', () => {
  it('has none at first, with rejected photos hidden', () => {
    expect(activeFilters(controls())).toEqual([])
  })

  it('names every filter and takes each one back', () => {
    const all = controls(
      {
        minStars: 3,
        filterColor: 'None',
        showJPEG: false,
        showRAW: false,
        showVideos: false,
        showExports: false,
        source: 'not-phone',
        onlyPicked: true,
        hideRejected: false,
        dateFilterActive: true,
        selectedDateLabel: '1 May 2024',
      },
      { search: 'alps', camera: 'X-T5', lens: '35mm' }
    )
    const active = activeFilters(all)
    expect(active.map(({ label }) => label)).toEqual([
      '“alps”',
      '1 May 2024',
      '3 stars and up',
      'No color',
      'Without JPEG',
      'Without RAW',
      'Without videos',
      'Without exports',
      'Without phone photos',
      'Picks only',
      'With rejects',
      'X-T5',
      '35mm',
    ])
    active.forEach(({ onRemove }) => onRemove())
    expect(all.finder.setSearch).toHaveBeenCalledWith('')
    expect(all.clearDateFilter).toHaveBeenCalledOnce()
    expect(all.setMinStars).toHaveBeenCalledWith(0)
    expect(all.setFilterColor).toHaveBeenCalledWith('Any')
    expect(all.setShowJPEG).toHaveBeenCalledWith(true)
    expect(all.setShowRAW).toHaveBeenCalledWith(true)
    expect(all.setShowVideos).toHaveBeenCalledWith(true)
    expect(all.setShowExports).toHaveBeenCalledWith(true)
    expect(all.setSource).toHaveBeenCalledWith(undefined)
    expect(all.setOnlyPicked).toHaveBeenCalledWith(false)
    expect(all.setHideRejected).toHaveBeenCalledWith(true)
    expect(all.finder.setCamera).toHaveBeenCalledWith('')
    expect(all.finder.setLens).toHaveBeenCalledWith('')
  })
})
