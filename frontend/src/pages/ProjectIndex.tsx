import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import AskBar from '../features/agent/AskBar'
import { useNarrowPage } from '../features/agent/agentSize'
import { Navigate, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AppHeader, BottomNav } from '../components/AppNav'
import ContextMenu from '../components/ContextMenu'
import type { MenuItem } from '../components/MenuEntries'
import { menuPlace, type MenuPlace } from '../components/menuPlace'
import { usePageMenu } from '../components/pageMenu'
import NoticeBar from '../components/NoticeBar'
import ProjectTile, { ProjectTileSkeleton } from '../components/ProjectTile'
import { Project } from '../features/projects/types'
import { unique, projectFromApi } from '../features/projects/utils'
import { PROJECTS } from '../features/projects/data'
import { carryOverArchive } from '../features/projects/archive'
import { useLastOpened } from '../features/projects/useLastOpened'
import ActiveFilters, { type ActiveFilter } from '../components/ActiveFilters'
import EmptyState from '../components/EmptyState'
import SwitchHint from '../features/moving/SwitchHint'
import { useWelcome } from '../features/moving/welcome'
import { useAuth } from '../features/auth/AuthContext'
import StateHint from '../components/StateHint'
import ArchiveIcon from '../shared/icons/ArchiveIcon'
import SettingsIcon from '../shared/icons/SettingsIcon'
import TrashIcon from '../shared/icons/TrashIcon'
import { useNewerAnswer } from '../shared/hooks/useNewerAnswer'
import { useShortcuts } from '../shared/hooks/useShortcuts'
import { startImport } from '../features/hub/importPhotos'
import { isMediaFile, photoFiles } from '../shared/photoFiles'
import CreateModal from '../components/modals/CreateModal'
import ProjectSettingsDialog from '../components/modals/ProjectSettingsDialog'
import {
  createProject,
  deleteProject,
  listProjects,
  updateProject,
  type ProjectApiResponse,
} from '../shared/api/projects'
import { updateAssetPreview } from '../shared/api/assets'
import DeleteModal from '../components/modals/DeleteModal'
import { FilterIcon, FolderIcon, PlusIcon } from '../features/workspace/components/icons'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const FILTER_PANEL_ID = 'project-filters-panel'

const FilterBar: React.FC<{
  projects: Project[]
  q: string
  setQ: (s: string) => void
  client: string
  setClient: (s: string) => void
  year: string
  setYear: (value: string) => void
  month: string
  setMonth: (value: string) => void
  tags: string[]
  setTags: (t: string[]) => void
  onClearFilters: () => void
  onEnter?: () => void
  id?: string
}> = ({
  projects,
  q,
  setQ,
  client,
  setClient,
  year,
  setYear,
  month,
  setMonth,
  tags,
  setTags,
  onClearFilters,
  onEnter,
  id,
}) => {
  const clients = useMemo(() => unique(projects.map((p) => p.client)), [projects])
  const allTags = useMemo(() => unique(projects.flatMap((p) => p.tags || [])), [projects])
  const years = useMemo(() => {
    const collected: number[] = []
    projects.forEach((p) => {
      if (!p.createdAt) return
      const parsed = new Date(p.createdAt)
      if (Number.isNaN(parsed.getTime())) return
      collected.push(parsed.getFullYear())
    })
    const set = Array.from(new Set(collected))
    return set.sort((a, b) => b - a).map(String)
  }, [projects])
  const [tagPickerOpen, setTagPickerOpen] = React.useState(false)
  const [tagSearch, setTagSearch] = React.useState('')
  const tagButtonRef = React.useRef<HTMLButtonElement | null>(null)
  const popoverRef = React.useRef<HTMLDivElement | null>(null)
  const filteredTags = useMemo(() => {
    if (!tagSearch) return allTags
    const lower = tagSearch.toLowerCase()
    return allTags.filter((tag) => tag.toLowerCase().includes(lower))
  }, [allTags, tagSearch])
  const toggleTag = React.useCallback(
    (value: string) => {
      setTags(tags.includes(value) ? tags.filter((t) => t !== value) : [...tags, value])
    },
    [setTags, tags]
  )
  const closePicker = React.useCallback(() => setTagPickerOpen(false), [])

  React.useEffect(() => {
    if (!tagPickerOpen) return
    const handleClick = (event: MouseEvent) => {
      const target = event.target as Node | null
      if (
        target &&
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        tagButtonRef.current &&
        !tagButtonRef.current.contains(target)
      ) {
        closePicker()
      }
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closePicker()
      }
    }
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKey)
    }
  }, [closePicker, tagPickerOpen])

  const handleClearAll = React.useCallback(() => {
    onClearFilters()
    setTagPickerOpen(false)
    setTagSearch('')
  }, [onClearFilters])

  const monthLabel = month ? (MONTHS[Number(month) - 1] ?? null) : null
  const hasFilterSelections = Boolean(q || client || year || month || tags.length)
  const activePills: Array<{ label: string; onClear: () => void }> = []
  if (client) activePills.push({ label: `Client: ${client}`, onClear: () => setClient('') })
  if (year) activePills.push({ label: `Year: ${year}`, onClear: () => setYear('') })
  if (month && monthLabel)
    activePills.push({ label: `Month: ${monthLabel}`, onClear: () => setMonth('') })

  return (
    <div
      id={id}
      role="region"
      aria-label="Project filters"
      className="mb-8 rounded-3xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-4 py-4 shadow-[0_8px_26px_rgba(31,30,27,0.05)]"
    >
      <div className="flex flex-wrap gap-4">
        <div className="flex-1 min-w-[220px]">
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted,#6B645B)]">
            <span className="mb-1 block">Search</span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  onEnter?.()
                }
              }}
              placeholder="Search projects…"
              className="w-full rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-3 py-2.5 text-[13px] font-normal normal-case outline-none placeholder:text-[var(--text-muted,#6B645B)]"
              data-testid="project-filter-search"
            />
          </label>
        </div>

        <div className="w-[160px]">
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted,#6B645B)]">
            <span className="mb-1 block">Client</span>
            <select
              value={client}
              onChange={(e) => setClient(e.target.value)}
              className="w-full rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-3 py-2.5 text-[13px] font-normal normal-case outline-none"
            >
              <option value="">All clients</option>
              {clients.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="w-[140px]">
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted,#6B645B)]">
            <span className="mb-1 block">Year</span>
            <select
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="w-full rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-3 py-2.5 text-[13px] font-normal normal-case outline-none"
            >
              <option value="">All years</option>
              {years.map((optionYear) => (
                <option key={optionYear} value={optionYear}>
                  {optionYear}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="w-[150px]">
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted,#6B645B)]">
            <span className="mb-1 block">Month</span>
            <select
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="w-full rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-3 py-2.5 text-[13px] font-normal normal-case outline-none"
            >
              <option value="">All months</option>
              {MONTHS.map((label, idx) => {
                const value = String(idx + 1)
                return (
                  <option key={label} value={value}>
                    {label}
                  </option>
                )
              })}
            </select>
          </label>
        </div>

        <div className="relative w-[160px]">
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted,#6B645B)]">
            Tags
          </span>
          <button
            type="button"
            ref={tagButtonRef}
            onClick={() => setTagPickerOpen((open) => !open)}
            className="flex w-full items-center justify-between rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-3 py-2 text-left text-[13px] text-[var(--text,#1F1E1B)] shadow-sm"
            aria-haspopup="dialog"
            aria-expanded={tagPickerOpen}
          >
            <span className="flex items-center gap-2">
              <svg
                width="14"
                height="14"
                viewBox="0 0 20 20"
                fill="none"
                aria-hidden
                className="text-[var(--text-muted,#6B645B)]"
              >
                <path
                  d="M5 3h10a1 1 0 0 1 .94.66l2.5 7a1 1 0 0 1-.94 1.34H2.5a1 1 0 0 1-.95-1.31l2.5-7A1 1 0 0 1 5 3zm5 12.5a1.5 1.5 0 1 1-1.5 1.5A1.5 1.5 0 0 1 10 15.5z"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>{tags.length ? `${tags.length} selected` : 'Choose tags'}</span>
            </span>
            <span className="text-[var(--text-muted,#6B645B)]">{tagPickerOpen ? '−' : '+'}</span>
          </button>
          {tagPickerOpen && (
            <div
              ref={popoverRef}
              className="absolute right-0 z-30 mt-2 w-64 rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] p-3 shadow-xl"
            >
              <div className="mb-2">
                <input
                  value={tagSearch}
                  onChange={(e) => setTagSearch(e.target.value)}
                  placeholder="Find tag…"
                  className="w-full rounded-xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-2 py-1.5 text-[12px] outline-none placeholder:text-[var(--text-muted,#6B645B)]"
                  autoFocus
                />
              </div>
              <div className="max-h-56 overflow-y-auto pr-1">
                {filteredTags.length ? (
                  filteredTags.map((tag) => (
                    <label
                      key={tag}
                      className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-[13px] text-[var(--text,#1F1E1B)] hover:bg-[var(--surface-subtle,#FBF7EF)]"
                    >
                      <input
                        type="checkbox"
                        checked={tags.includes(tag)}
                        onChange={() => toggleTag(tag)}
                        className="accent-[var(--primary,#A56A4A)]"
                      />
                      <span className="flex-1">{tag}</span>
                    </label>
                  ))
                ) : (
                  <div className="px-1.5 py-2 text-[12px] text-[var(--text-muted,#6B645B)]">
                    No tags found
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-start gap-4">
        <div className="flex-1 min-w-[240px] rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface-subtle,#FBF7EF)] px-3 py-2">
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted,#6B645B)]">
            Selected tags
          </div>
          <div className="tag-strip flex w-full flex-nowrap gap-1.5">
            {tags.length ? (
              tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-2.5 py-0.5 text-[11px] text-[var(--text,#1F1E1B)]"
                >
                  <span>{tag}</span>
                  <span aria-hidden>×</span>
                </button>
              ))
            ) : (
              <span className="inline-flex items-center text-[12px] text-[var(--text-muted,#6B645B)]">
                No tags selected
              </span>
            )}
          </div>
        </div>

        <div className="flex min-w-[200px] flex-1 flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            {activePills.length ? (
              activePills.map((pill) => (
                <button
                  key={pill.label}
                  type="button"
                  onClick={pill.onClear}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border,#E1D3B9)] bg-[var(--surface-subtle,#FBF7EF)] px-3 py-1 text-[11px] text-[var(--text,#1F1E1B)]"
                >
                  <span>{pill.label}</span>
                  <span aria-hidden>×</span>
                </button>
              ))
            ) : (
              <span className="text-[12px] text-[var(--text-muted,#6B645B)]">
                No additional filters
              </span>
            )}
          </div>
          <div>
            <button
              type="button"
              onClick={handleClearAll}
              disabled={!hasFilterSelections}
              className="inline-flex items-center gap-2 rounded-full border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-3 py-1.5 text-[12px] text-[var(--text,#1F1E1B)] disabled:opacity-60"
            >
              Clear filters
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

const TILE_GRID =
  'grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-[repeat(auto-fill,minmax(230px,1fr))] lg:gap-5'

type ArchiveChange = { projectId: string; archived: boolean }
type Notice = { message: string; undo?: ArchiveChange }

/** The start page with all current projects, or the archive. */
export default function ProjectIndex({ archiveMode = false }: { archiveMode?: boolean }) {
  const navigate = useNavigate()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { update } = useLastOpened()
  const queryClient = useQueryClient()

  const [q, setQ] = useState('')
  const [client, setClient] = useState('')
  const [year, setYear] = useState('')
  const [month, setMonth] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [editProject, setEditProject] = useState<Project | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const isMobileLayout = useCompactLayout().compact

  const closeNotice = useCallback(() => setNotice(null), [])

  const {
    data: apiProjects,
    isLoading: loadingProjects,
    isError: projectsError,
    error: projectsErrorObj,
  } = useQuery<ProjectApiResponse[], Error>({
    queryKey: ['projects'],
    queryFn: listProjects,
  })
  useNewerAnswer('/v1/projects', () => {
    void queryClient.invalidateQueries({ queryKey: ['projects'] })
  })

  const { user } = useAuth()
  const { checking, welcome } = useWelcome(user?.id, !archiveMode && apiProjects?.length === 0)

  useEffect(() => {
    if (!apiProjects) return
    void carryOverArchive(apiProjects).then((changed) => {
      if (changed) queryClient.invalidateQueries({ queryKey: ['projects'] })
    })
  }, [apiProjects, queryClient])

  const dynamicProjects = useMemo<Project[]>(() => {
    if (!apiProjects) return []
    return apiProjects.map((proj) => projectFromApi(proj))
  }, [apiProjects])

  const includeDemoProjects =
    import.meta.env.DEV && import.meta.env.VITE_ENABLE_DEMO_PROJECTS === 'true'

  const baseProjects = useMemo(
    () => (includeDemoProjects ? [...dynamicProjects, ...PROJECTS] : dynamicProjects),
    [dynamicProjects, includeDemoProjects]
  )

  const patchCachedProject = useCallback(
    (projectId: string, patch: Partial<ProjectApiResponse>) => {
      queryClient.setQueryData<ProjectApiResponse[]>(['projects'], (projects) =>
        projects?.map((project) => (project.id === projectId ? { ...project, ...patch } : project))
      )
    },
    [queryClient]
  )

  const setArchived = useCallback(
    async ({ projectId, archived }: ArchiveChange) => {
      // A list that is still loading would bring back the old state.
      await queryClient.cancelQueries({ queryKey: ['projects'] })
      patchCachedProject(projectId, { archived })
      setNotice({
        message: archived ? 'Project moved to the archive.' : 'Project moved back to the projects.',
        undo: { projectId, archived: !archived },
      })
      try {
        await updateProject(projectId, { archived })
      } catch (err) {
        patchCachedProject(projectId, { archived: !archived })
        const reason = err instanceof Error ? err.message : 'Unknown error'
        setNotice({
          message: `Could not ${archived ? 'archive' : 'restore'} the project: ${reason}`,
        })
      }
    },
    [patchCachedProject, queryClient]
  )

  const previewMutation = useMutation({
    mutationFn: ({ projectId, assetId }: { projectId: string; assetId: string }) =>
      updateAssetPreview(projectId, assetId, true, { makePrimary: true }),
  })

  const deleteMutation = useMutation({
    mutationFn: ({
      projectId,
      confirmTitle,
      deleteAssets,
    }: {
      projectId: string
      confirmTitle: string
      deleteAssets: boolean
    }) => deleteProject(projectId, { confirmTitle, deleteAssets }),
    onSuccess: (_data, vars) => {
      setDeleteError(null)
      setDeleteTarget(null)
      setEditProject((prev) => (prev && prev.id === vars.projectId ? null : prev))
      setEditOpen(false)
      queryClient.invalidateQueries({ queryKey: ['projects'] })
    },
    onError: (err: unknown) => {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete project')
    },
  })

  const handleSelectPrimary = useCallback(
    async (projectId: string, assetId: string) => {
      const project = baseProjects.find((p) => p.id === projectId)
      if (!project) return
      const previews = (project.previewImages ?? []).slice().sort((a, b) => a.order - b.order)
      const index = previews.findIndex((img) => img.assetId === assetId)
      if (index <= 0) return

      await previewMutation.mutateAsync({ projectId, assetId })

      const reordered = previews.slice()
      const [selected] = reordered.splice(index, 1)
      reordered.unshift({ ...selected })
      const normalized = reordered.map((img, order) => ({ ...img, order }))
      const primaryUrl = normalized[0]?.url ?? null

      setEditProject((prev) =>
        prev && prev.id === projectId
          ? { ...prev, previewImages: normalized, image: primaryUrl }
          : prev
      )

      queryClient.setQueryData<ProjectApiResponse[] | undefined>(['projects'], (old) => {
        if (!old) return old
        const idx = old.findIndex((p) => p.id === projectId)
        if (idx === -1) return old
        const next = old.slice()
        const existing = next[idx].preview_images ?? []
        const srcIdx = existing.findIndex((img) => img.asset_id === assetId)
        if (srcIdx > 0) {
          const clone = existing.slice()
          const [entry] = clone.splice(srcIdx, 1)
          clone.unshift({ ...entry })
          next[idx] = {
            ...next[idx],
            preview_images: clone.map((img, order) => ({ ...img, order })),
          }
        }
        return next
      })

      queryClient.invalidateQueries({ queryKey: ['projects'] })
    },
    [baseProjects, previewMutation, queryClient]
  )

  const allTags = useMemo(() => unique(baseProjects.flatMap((p) => p.tags || [])), [baseProjects])
  const visible = useMemo(
    () => baseProjects.filter((p) => Boolean(p.archived) === archiveMode),
    [archiveMode, baseProjects]
  )
  const filtered = useMemo(
    () =>
      visible.filter((p) => {
        const title = p.title || ''
        const matchesSearch = !q || title.toLowerCase().includes(q.toLowerCase())
        const matchesClient = !client || p.client === client
        const projectTags = p.tags || []
        const matchesTags = !tags.length || projectTags.some((t) => tags.includes(t))
        let createdYear: string | null = null
        let createdMonth: string | null = null
        if (p.createdAt) {
          const parsed = new Date(p.createdAt)
          if (!Number.isNaN(parsed.getTime())) {
            createdYear = String(parsed.getFullYear())
            createdMonth = String(parsed.getMonth() + 1)
          }
        }
        const matchesYear = !year || (createdYear !== null && createdYear === year)
        const matchesMonth = !month || (createdMonth !== null && createdMonth === month)
        return matchesSearch && matchesClient && matchesYear && matchesMonth && matchesTags
      }),
    [client, month, q, tags, visible, year]
  )

  const closeCreateModal = useCallback(() => {
    setModalOpen(false)
    setCreateError(null)
  }, [])

  const openCreateModal = useCallback(() => {
    setCreateError(null)
    setModalOpen(true)
  }, [])

  const openNewProject = ({ id }: ProjectApiResponse) => {
    setCreateError(null)
    closeCreateModal()
    queryClient.invalidateQueries({ queryKey: ['projects'] })
    update(id)
    navigate(`/projects/${id}`)
  }

  const createMutation = useMutation({
    mutationFn: createProject,
    onSuccess: openNewProject,
    onError: (err: unknown) => {
      setCreateError(err instanceof Error ? err.message : '')
    },
  })

  function createProjectHandler(title: string, desc: string, clientName: string, tgs: string[]) {
    const payload = {
      title: title || 'Untitled project',
      client: clientName === 'Unassigned' ? undefined : clientName,
      note: desc || undefined,
      tags: tgs,
    }
    setCreateError(null)
    createMutation.mutate(payload)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        openCreateModal()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openCreateModal])

  const onOpen = useCallback(
    (id: string) => {
      update(id)
      navigate(`/projects/${id}`)
    },
    [navigate, update]
  )
  const onArchive = (id: string) => void setArchived({ projectId: id, archived: true })
  const onUnarchive = (id: string) => void setArchived({ projectId: id, archived: false })

  const openEditor = useCallback((p: Project) => {
    setEditProject(p)
    setEditOpen(true)
  }, [])
  const closeEditor = () => {
    setEditOpen(false)
  }

  /** The dialog shows the message if this fails and stays open. */
  const handleSave = async (updated: Project) => {
    const saved = await updateProject(updated.id, {
      title: updated.title,
      // An empty text clears the field, null would leave it unchanged.
      client: updated.client === 'Unassigned' ? '' : updated.client,
      note: updated.note ?? '',
      tags: updated.tags ?? [],
    })
    patchCachedProject(updated.id, {
      title: saved.title,
      client: saved.client,
      note: saved.note,
      tags: saved.tags,
      updated_at: saved.updated_at,
    })
    closeEditor()
  }

  const [menu, setMenu] = useState<{ place: MenuPlace; project: Project } | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])
  const menuItems = (project: Project): MenuItem[] => [
    {
      key: 'open',
      label: 'Open',
      icon: <FolderIcon className="h-5 w-5" />,
      onSelect: () => onOpen(project.id),
    },
    {
      key: 'tab',
      label: 'Open in new tab',
      onSelect: () => window.open(`/projects/${project.id}`, '_blank', 'noopener'),
    },
    {
      key: 'settings',
      separated: true,
      label: 'Project settings',
      icon: <SettingsIcon className="h-5 w-5" />,
      onSelect: () => openEditor(project),
    },
    {
      key: 'archive',
      label: archiveMode ? 'Move back to the projects' : 'Archive',
      icon: <ArchiveIcon className="h-5 w-5" />,
      onSelect: () => (archiveMode ? onUnarchive(project.id) : onArchive(project.id)),
    },
    {
      key: 'delete',
      separated: true,
      label: 'Delete project…',
      icon: <TrashIcon className="h-5 w-5" />,
      onSelect: () => handleRequestDelete(project),
    },
  ]
  const searchProjects = () => {
    flushSync(() => setFiltersOpen(true))
    document.getElementById(FILTER_PANEL_ID)?.querySelector('input')?.focus()
  }
  useShortcuts({ n: archiveMode ? undefined : openCreateModal, '/': searchProjects })
  usePageMenu([
    ...(archiveMode
      ? []
      : [
          {
            key: 'new',
            label: 'New project',
            icon: <PlusIcon className="h-5 w-5" />,
            shortcut: 'N',
            onSelect: openCreateModal,
          },
        ]),
    {
      key: 'search',
      label: 'Search',
      icon: <FilterIcon className="h-5 w-5" />,
      shortcut: '/',
      onSelect: searchProjects,
    },
  ])

  const activeFilters: ActiveFilter[] = tags.map((tag) => ({
    label: tag,
    onRemove: () => setTags(tags.filter((other) => other !== tag)),
  }))
  if (month)
    activeFilters.unshift({ label: MONTHS[Number(month) - 1], onRemove: () => setMonth('') })
  if (year) activeFilters.unshift({ label: year, onRemove: () => setYear('') })
  if (client) activeFilters.unshift({ label: client, onRemove: () => setClient('') })
  if (q.trim()) activeFilters.unshift({ label: `“${q.trim()}”`, onRemove: () => setQ('') })
  const filterCount = activeFilters.length
  const hasAnyFilters = Boolean(q || client || year || month || tags.length)
  const toggleFilters = useCallback(() => {
    setFiltersOpen((open) => !open)
  }, [])
  const clearFilters = () => {
    setQ('')
    setClient('')
    setYear('')
    setMonth('')
    setTags([])
  }

  const handleRequestDelete = useCallback((project: Project) => {
    setDeleteTarget(project)
    setDeleteError(null)
  }, [])

  const closeDeleteModal = useCallback(() => {
    if (deleteMutation.isPending) return
    setDeleteTarget(null)
    setDeleteError(null)
  }, [deleteMutation.isPending])

  const handleDeleteConfirm = useCallback(
    ({ confirmTitle, deleteAssets }: { confirmTitle: string; deleteAssets: boolean }) => {
      if (!deleteTarget) return
      setDeleteError(null)
      deleteMutation.mutate({ projectId: deleteTarget.id, confirmTitle, deleteAssets })
    },
    [deleteMutation, deleteTarget]
  )

  const showLoadingSkeleton = loadingProjects && !apiProjects
  const title = archiveMode ? 'Archive' : 'Projects'
  const headerCopy = archiveMode
    ? 'Archived projects are hidden from the start page. Their photos stay in the library.'
    : `${filtered.length} ${filtered.length === 1 ? 'project' : 'projects'}`
  const stateBlocks = (
    <>
      {projectsError && (
        <StateHint
          message={`Could not load projects from server: ${projectsErrorObj?.message ?? 'Unknown error'}`}
        />
      )}
      {apiProjects && !filtered.length && !checking ? (
        hasAnyFilters ? (
          <StateHint
            message="No projects match your current filters."
            actionLabel="Clear filters"
            onAction={clearFilters}
          />
        ) : archiveMode ? (
          <EmptyState icon={<ArchiveIcon />} title="The archive is empty">
            Archive projects that are done. They leave the start page and keep their photos. Open
            the settings of a project on the start page and choose Archive.
          </EmptyState>
        ) : (
          <EmptyState
            icon={<FolderIcon />}
            title={baseProjects.length ? 'All projects are in the archive' : 'No projects yet'}
            action={{ label: 'Create project', onSelect: openCreateModal }}
            secondAction={
              baseProjects.length
                ? undefined
                : { label: 'Import photos', onSelect: () => fileInputRef.current?.click() }
            }
            extra={baseProjects.length ? undefined : <SwitchHint />}
          >
            {baseProjects.length
              ? null
              : 'A project holds the photos of a trip, a client or a day, with their edits. You can also import photos first and sort them into projects later.'}
          </EmptyState>
        )
      ) : null}
    </>
  )

  const filterLabel = filterCount ? `Filters (${filterCount})` : 'Filters'
  const narrow = useNarrowPage()
  const nothingToFilter = Boolean(apiProjects) && !filtered.length && !hasAnyFilters
  const header = (
    <AppHeader title={title}>
      {nothingToFilter ? null : isMobileLayout ? (
        <button
          type="button"
          onClick={toggleFilters}
          aria-label={filterLabel}
          aria-expanded={filtersOpen}
          aria-controls={FILTER_PANEL_ID}
          className="icon-button relative"
        >
          <FilterIcon className="h-5 w-5" aria-hidden="true" />
          {filterCount ? (
            <span
              aria-hidden="true"
              className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--primary,#A56A4A)] px-1 text-[11px] font-semibold text-[var(--primary-contrast,#FFFFFF)]"
            >
              {filterCount}
            </span>
          ) : null}
        </button>
      ) : (
        <button
          type="button"
          onClick={toggleFilters}
          aria-expanded={filtersOpen}
          aria-controls={FILTER_PANEL_ID}
          className={`inline-flex h-9 items-center whitespace-nowrap rounded-full border px-4 text-[13px] ${
            filterCount
              ? 'border-primary bg-surface-muted font-semibold'
              : filtersOpen
                ? 'border-text'
                : 'border-border hover:border-text-muted'
          }`}
        >
          {filterLabel}
        </button>
      )}
      {archiveMode ? null : (
        <button
          type="button"
          onClick={openCreateModal}
          aria-label="New project"
          title="New project (N)"
          data-testid="new-project-button"
          className={
            isMobileLayout || narrow
              ? 'icon-button'
              : 'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--primary,#A56A4A)] px-4 text-[13px] font-semibold text-[var(--primary-contrast,#FFFFFF)] hover:bg-[var(--primary-strong,#8D5336)]'
          }
        >
          <PlusIcon
            className={isMobileLayout || narrow ? 'h-5 w-5' : 'h-4 w-4'}
            aria-hidden="true"
          />
          {isMobileLayout || narrow ? null : 'New project'}
        </button>
      )}
    </AppHeader>
  )

  if (welcome) return <Navigate to="/switch" state={{ welcome: true }} replace />

  return (
    <div className="min-h-dvh bg-[var(--surface-subtle,#FBF7EF)] text-[var(--text,#1F1E1B)]">
      <div className="sticky top-0 z-40">{header}</div>
      <main
        className={
          isMobileLayout
            ? 'pb-24 pl-4 pr-[calc(1rem+var(--safe-right))] pt-4'
            : 'mx-auto max-w-[1800px] py-6 pl-6 pr-[calc(1.5rem+var(--safe-right))]'
        }
      >
        <AskBar className="mb-5" />
        {filtersOpen ? (
          <FilterBar
            id={FILTER_PANEL_ID}
            projects={visible}
            q={q}
            setQ={setQ}
            client={client}
            setClient={setClient}
            year={year}
            setYear={setYear}
            month={month}
            setMonth={setMonth}
            tags={tags}
            setTags={setTags}
            onClearFilters={clearFilters}
            onEnter={() => {
              if (filtered.length > 0) onOpen(filtered[0].id)
            }}
          />
        ) : (
          <ActiveFilters
            filters={activeFilters}
            summary={`${filtered.length} of ${visible.length} ${visible.length === 1 ? 'project' : 'projects'}`}
            onClear={clearFilters}
            className="mb-4"
          />
        )}
        {isMobileLayout ? null : (
          <header className="mb-4">
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            {apiProjects ? (
              <p className="text-sm text-[var(--text-muted,#6B645B)]">{headerCopy}</p>
            ) : null}
          </header>
        )}
        {stateBlocks}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={photoFiles()}
          aria-label="Photos to import"
          className="hidden"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []).filter(isMediaFile)
            event.target.value = ''
            if (!files.length) return
            startImport(files, queryClient)
            navigate('/library')
          }}
        />
        {showLoadingSkeleton ? (
          <div className={TILE_GRID}>
            {Array.from({ length: isMobileLayout ? 6 : 10 }, (_, index) => (
              <ProjectTileSkeleton key={index} />
            ))}
          </div>
        ) : (
          <div className={TILE_GRID}>
            {filtered.map((project) => (
              <ProjectTile
                key={project.id}
                project={project}
                onOpen={onOpen}
                onEdit={openEditor}
                onContextMenu={(target, event) => {
                  const place = menuPlace(event)
                  if (place) setMenu({ place, project: target })
                }}
              />
            ))}
          </div>
        )}
      </main>
      {isMobileLayout ? <BottomNav className="fixed inset-x-0 bottom-0 z-40" /> : null}
      {menu ? (
        <ContextMenu
          place={menu.place}
          label="Project"
          title={menu.project.title}
          items={menuItems(menu.project)}
          onClose={closeMenu}
        />
      ) : null}
      {notice ? (
        <NoticeBar
          notice={notice}
          onClose={closeNotice}
          onUndo={notice.undo ? () => void setArchived(notice.undo!) : undefined}
        />
      ) : null}
      <ProjectSettingsDialog
        open={editOpen}
        project={editProject}
        onClose={closeEditor}
        onSave={handleSave}
        archived={archiveMode}
        onArchive={(id) => {
          closeEditor()
          onArchive(id)
        }}
        onUnarchive={(id) => {
          closeEditor()
          onUnarchive(id)
        }}
        existingTags={allTags}
        onSelectCover={handleSelectPrimary}
        onRequestDelete={handleRequestDelete}
      />
      <CreateModal
        open={modalOpen}
        onClose={closeCreateModal}
        onCreate={createProjectHandler}
        onRestored={openNewProject}
        existingTags={allTags}
        busy={createMutation.isPending}
        error={createError}
      />
      <DeleteModal
        open={Boolean(deleteTarget)}
        project={deleteTarget}
        onClose={closeDeleteModal}
        onConfirm={handleDeleteConfirm}
        busy={deleteMutation.isPending}
        error={deleteError}
      />
    </div>
  )
}
