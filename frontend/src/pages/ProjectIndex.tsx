import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNarrowPage, usePageFrom } from '../features/agent/agentSize'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AppHeader, BottomNav } from '../components/AppNav'
import ListProgress from '../components/ListProgress'
import PageTitle from '../components/PageTitle'
import ContextMenu from '../components/ContextMenu'
import type { MenuItem } from '../components/MenuEntries'
import { OverflowMenu } from '../components/OverflowMenu'
import { menuPlace, type MenuPlace } from '../components/menuPlace'
import { usePageMenu } from '../components/pageMenu'
import NoticeBar from '../components/NoticeBar'
import ProjectTile, { ProjectTileSkeleton } from '../components/ProjectTile'
import { useProjectPlace } from '../features/projects/useProjectPlace'
import { Project } from '../features/projects/types'
import { unique, projectFromApi } from '../features/projects/utils'
import ProjectFilters from '../features/projects/ProjectFilters'
import {
  fitsFilters,
  MONTHS,
  NO_PROJECT_FILTERS,
  type ProjectFilterValues,
} from '../features/projects/filters'
import { PROJECTS } from '../features/projects/data'
import { carryOverArchive } from '../features/projects/archive'
import { useLastOpened } from '../features/projects/useLastOpened'
import ActiveFilters, { clearAndFocus, type ActiveFilter } from '../components/ActiveFilters'
import EmptyState from '../components/EmptyState'
import NoConnection from '../components/NoConnection'
import { useNoConnection } from '../shared/hooks/useNoConnection'
import SwitchHint from '../features/moving/SwitchHint'
import { useWelcome } from '../features/moving/welcome'
import { useAuth } from '../features/auth/AuthContext'
import NoResults from '../components/NoResults'
import ArchiveIcon from '../shared/icons/ArchiveIcon'
import NewTabIcon from '../shared/icons/NewTabIcon'
import SettingsIcon from '../shared/icons/SettingsIcon'
import TrashIcon from '../shared/icons/TrashIcon'
import { useNewerAnswer } from '../shared/hooks/useNewerAnswer'
import { useShortcuts } from '../shared/hooks/useShortcuts'
import { startImport } from '../features/hub/importPhotos'
import { isMediaFile, photoFiles } from '../shared/photoFiles'
import CreateModal from '../components/modals/CreateModal'
import RestoreDialog from '../components/modals/RestoreDialog'
import { backupUrl } from '../shared/api/backups'
import { triggerBrowserDownload } from '../shared/downloads'
import ProjectSettingsDialog from '../components/modals/ProjectSettingsDialog'
import {
  createProject,
  deleteProject,
  getProject,
  listProjects,
  updateProject,
  type ProjectApiResponse,
  type ProjectCreatePayload,
} from '../shared/api/projects'
import { requestFirstPhotos, updateAssetPreview } from '../shared/api/assets'
import { canDo } from '../shared/library'
import DeleteModal from '../components/modals/DeleteModal'
import {
  ChevronRightIcon,
  ExportIcon,
  FilterIcon,
  FolderIcon,
  ImportIcon,
  PlusIcon,
} from '../features/workspace/components/icons'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { useHoldsBack } from '../shared/mobileData'
import PhoneAccess from '../features/phone/PhoneAccess'
import { PhoneIcon } from '../shared/icons/PhoneIcon'
import { isCloudPaused } from '../shared/native'
import { usePhotosHere } from '../features/phone/usePhotosHere'
import { count as countOf, t as say } from '../shared/i18n'
import LoadFailed from '../components/LoadFailed'

function PlacedProjectTile(props: React.ComponentProps<typeof ProjectTile>) {
  const { id, serverMissing, assetCount } = props.project
  return (
    <ProjectTile {...props} place={useProjectPlace(id, Boolean(serverMissing && assetCount))} />
  )
}

const countProjects = (number: number) => countOf(number, '{n} project', '{n} projects')

const FILTERS_ID = 'project-filters'

const TILE_GRID =
  'grid grid-cols-2 gap-3 large-letters:grid-cols-1 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-[repeat(auto-fill,minmax(230px,1fr))] lg:gap-5'

type ArchiveChange = { projectId: string; archived: boolean }
type Notice = { message: string; undo?: ArchiveChange }

/** The start page with all current projects, or the archive. */
export default function ProjectIndex({ archiveMode = false }: { archiveMode?: boolean }) {
  const navigate = useNavigate()
  const holdsBack = useHoldsBack()
  const photosHere = usePhotosHere(holdsBack)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { update } = useLastOpened()
  const queryClient = useQueryClient()

  const [q, setQ] = useState('')
  const [filters, setFilters] = useState(NO_PROJECT_FILTERS)
  const changeFilters = useCallback(
    (patch: Partial<ProjectFilterValues>) => setFilters((old) => ({ ...old, ...patch })),
    []
  )
  /** The button that the open filters belong to. */
  const [filtersAt, setFiltersAt] = useState<DOMRect | null>(null)
  const closeFilters = useCallback(() => setFiltersAt(null), [])
  const [restoring, setRestoring] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const filterButton = useRef<HTMLButtonElement>(null)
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
    isError: projectsError,
    error: projectsErrorObj,
    refetch: loadAgain,
  } = useQuery<ProjectApiResponse[], Error>({
    queryKey: ['projects'],
    queryFn: listProjects,
  })
  useNewerAnswer('/v1/projects', () => {
    void queryClient.invalidateQueries({ queryKey: ['projects'] })
  })

  const { user } = useAuth()
  const { checking, welcome } = useWelcome(
    user?.id,
    // It asks where the photos come from, which only a server can fetch.
    !archiveMode && canDo('server') && apiProjects?.length === 0
  )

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
        message: archived
          ? say('Project moved to the archive.')
          : say('Project moved back to the projects.'),
        undo: { projectId, archived: !archived },
      })
      try {
        await updateProject(projectId, { archived })
      } catch (err) {
        patchCachedProject(projectId, { archived: !archived })
        const reason = err instanceof Error ? err.message : say('Unknown error')
        setNotice({
          message: archived
            ? say('Could not archive the project: {reason}', { reason })
            : say('Could not restore the project: {reason}', { reason }),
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
      setDeleteError(err instanceof Error ? err.message : say('Failed to delete project'))
    },
  })

  // The list only has the cover, not the photos to choose another one from.
  const edited = editOpen && editProject?.source === 'api' ? editProject : null
  const { data: editedDetail } = useQuery({
    queryKey: ['project', edited?.id],
    queryFn: () => getProject(edited!.id),
    enabled: Boolean(edited),
    staleTime: 0,
  })
  const projectToEdit = useMemo(
    () =>
      editProject && editedDetail?.id === editProject.id
        ? { ...editProject, previewImages: projectFromApi(editedDetail).previewImages }
        : editProject,
    [editProject, editedDetail]
  )

  const handleSelectPrimary = useCallback(
    async (projectId: string, assetId: string) => {
      await previewMutation.mutateAsync({ projectId, assetId })
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
      await queryClient.invalidateQueries({ queryKey: ['project', projectId] })
    },
    [previewMutation, queryClient]
  )

  const allTags = useMemo(() => unique(baseProjects.flatMap((p) => p.tags || [])), [baseProjects])
  const visible = useMemo(
    () => baseProjects.filter((p) => Boolean(p.archived) === archiveMode),
    [archiveMode, baseProjects]
  )
  const search = q.trim()
  const filtered = useMemo(
    () => visible.filter((project) => fitsFilters(project, search, filters)),
    [filters, search, visible]
  )

  const closeCreateModal = useCallback(() => {
    setModalOpen(false)
    setCreateError(null)
  }, [])

  const openCreateModal = useCallback(() => {
    setCreateError(null)
    setModalOpen(true)
  }, [])

  const openNewProject = ({ id }: ProjectApiResponse, phonePhotos = false) => {
    setCreateError(null)
    closeCreateModal()
    setRestoring(false)
    queryClient.invalidateQueries({ queryKey: ['projects'] })
    update(id)
    if (phonePhotos) navigate(`/projects/${id}`, { state: { phonePhotos } })
    else navigate(`/projects/${id}`)
  }

  const createMutation = useMutation({
    mutationFn: ({ payload }: { payload: ProjectCreatePayload; phonePhotos: boolean }) =>
      createProject(payload),
    onSuccess: (project, { phonePhotos }) => openNewProject(project, phonePhotos),
    onError: (err: unknown) => {
      setCreateError(err instanceof Error ? err.message : '')
    },
  })

  function createProjectHandler(
    title: string,
    desc: string,
    clientName: string,
    tgs: string[],
    phonePhotos: boolean
  ) {
    const payload = {
      title: title || say('Untitled project'),
      client: clientName === 'Unassigned' ? undefined : clientName,
      note: desc || undefined,
      tags: tgs,
    }
    setCreateError(null)
    createMutation.mutate({ payload, phonePhotos })
  }

  const onOpen = useCallback(
    (id: string) => {
      requestFirstPhotos(id)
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
    const known = apiProjects?.find(({ id }) => id === updated.id)
    // An empty text clears the field, null would leave it unchanged.
    const client = updated.client === 'Unassigned' ? '' : updated.client
    const note = updated.note ?? ''
    const saved = await updateProject(updated.id, {
      // Only what is new: a text from an earlier version may be longer than allowed now.
      ...(updated.title === known?.title ? {} : { title: updated.title }),
      ...(client === (known?.client ?? '') ? {} : { client }),
      ...(note === (known?.note ?? '') ? {} : { note }),
      tags: updated.tags ?? [],
    })
    patchCachedProject(updated.id, {
      title: saved.title,
      client: saved.client,
      note: saved.note,
      tags: saved.tags,
      updated_at: saved.updated_at,
    })
  }

  const [menu, setMenu] = useState<{ place: MenuPlace; project: Project } | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])
  const menuItems = (project: Project): MenuItem[] => [
    {
      key: 'open',
      label: say('Open'),
      icon: <FolderIcon className="h-5 w-5" />,
      onSelect: () => onOpen(project.id),
    },
    {
      key: 'tab',
      label: say('Open in new tab'),
      icon: <NewTabIcon className="h-5 w-5" />,
      onSelect: () => window.open(`/projects/${project.id}`, '_blank', 'noopener'),
    },
    {
      key: 'settings',
      separated: true,
      label: say('Project settings'),
      icon: <SettingsIcon className="h-5 w-5" />,
      onSelect: () => openEditor(project),
    },
    {
      key: 'archive',
      label: archiveMode ? say('Unarchive') : say('Archive', undefined, 'put away'),
      icon: <ArchiveIcon className="h-5 w-5" />,
      onSelect: () => (archiveMode ? onUnarchive(project.id) : onArchive(project.id)),
    },
    ...(project.source === 'api' && canDo('server')
      ? [
          {
            key: 'backup',
            label: say('Download a backup'),
            icon: <ExportIcon className="h-5 w-5" />,
            onSelect: () => triggerBrowserDownload(backupUrl(project.id)),
          },
        ]
      : []),
    ...(canDo('delete-project')
      ? [
          {
            key: 'delete',
            danger: true,
            separated: true,
            label: say('Delete project…'),
            icon: <TrashIcon className="h-5 w-5" />,
            onSelect: () => handleRequestDelete(project),
          },
        ]
      : []),
  ]
  const searchProjects = () => {
    searchRef.current?.focus()
    searchRef.current?.select()
  }
  const choosePhotos = () => fileInputRef.current?.click()
  useShortcuts({ n: archiveMode ? undefined : openCreateModal, '/': searchProjects })
  usePageMenu([
    ...(archiveMode
      ? []
      : [
          {
            key: 'new',
            label: say('New project'),
            icon: <PlusIcon className="h-5 w-5" />,
            shortcut: 'N',
            onSelect: openCreateModal,
          },
        ]),
    {
      key: 'search',
      label: say('Search'),
      icon: <FilterIcon className="h-5 w-5" />,
      shortcut: '/',
      onSelect: searchProjects,
    },
  ])

  const { client, year, month, tags } = filters
  const activeFilters: ActiveFilter[] = [
    ...(client ? [{ label: client, onRemove: () => changeFilters({ client: '' }) }] : []),
    ...(year ? [{ label: year, onRemove: () => changeFilters({ year: '' }) }] : []),
    ...(month
      ? [{ label: MONTHS[Number(month) - 1], onRemove: () => changeFilters({ month: '' }) }]
      : []),
    ...tags.map((tag) => ({
      label: tag,
      onRemove: () => changeFilters({ tags: tags.filter((other) => other !== tag) }),
    })),
  ]
  // The button counts only what its panel holds.
  const filterCount = activeFilters.length
  if (search) activeFilters.unshift({ label: `“${search}”`, onRemove: () => setQ('') })
  const clearAll = () => {
    setQ('')
    setFilters(NO_PROJECT_FILTERS)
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

  const noConnection = useNoConnection()
  const showLoadingSkeleton = !apiProjects && !projectsError
  const title = archiveMode ? say('Archive') : say('Projects')
  const allArchived = !archiveMode && baseProjects.length > 0 && !visible.length
  const headerCopy = archiveMode
    ? say('Archived projects are hidden from the start page. Their photos stay in the library.')
    : allArchived
      ? null
      : countProjects(filtered.length)
  const stateBlocks = (
    <>
      {projectsError && (
        <LoadFailed onRetry={loadAgain} className="mb-4">
          {say('Could not load the projects. {message}', {
            message: projectsErrorObj?.message ?? say('Unknown error'),
          })}
        </LoadFailed>
      )}
      {apiProjects && !filtered.length && !checking ? (
        <div className="grid flex-1 place-items-center">
          {activeFilters.length ? (
            <NoResults projects onReset={() => clearAndFocus(filterButton, clearAll)} />
          ) : archiveMode ? (
            <EmptyState icon={<ArchiveIcon />} title={say('The archive is empty')}>
              {say(
                'Archive projects that are done. They leave the start page and keep their photos. Open the menu of a project on the start page and choose Archive.'
              )}
            </EmptyState>
          ) : allArchived ? (
            <EmptyState
              icon={<ArchiveIcon />}
              title={say('All projects are in the archive')}
              extra={
                <Link to="/archive" className="btn btn--secondary">
                  {say('Go to the archive')}
                </Link>
              }
            >
              {say(
                'To bring a project back here, open its menu in the archive and choose Unarchive.'
              )}
            </EmptyState>
          ) : !baseProjects.length && isCloudPaused() ? (
            <EmptyState
              icon={<PhoneIcon />}
              title={say('Phone photos')}
              extra={<PhoneAccess start />}
            >
              {say(
                'Your camera photos appear here automatically. Choose Albums for other folders.'
              )}
            </EmptyState>
          ) : (
            <EmptyState
              icon={<FolderIcon />}
              title={say('No projects yet')}
              action={{ label: say('Create project'), onSelect: openCreateModal }}
              secondAction={
                canDo('import')
                  ? { label: say('Import photos into the library'), onSelect: choosePhotos }
                  : undefined
              }
              extra={canDo('import') ? <SwitchHint /> : undefined}
            >
              {canDo('import')
                ? say(
                    'A project holds the photos of a trip, a client or a day, with their edits. You can also import photos first and sort them into projects later.'
                  )
                : say('A project holds the photos of a trip, a client or a day, with their edits.')}
            </EmptyState>
          )}
        </div>
      ) : null}
    </>
  )

  const filterLabel = filterCount ? say('Filters ({filterCount})', { filterCount }) : say('Filters')
  const narrow = useNarrowPage()
  const nothingToFilter = Boolean(apiProjects) && !filtered.length && !activeFilters.length
  const small = isMobileLayout || narrow
  const showImportWord = usePageFrom(1180)
  const addItems: MenuItem[] = !canDo('import')
    ? []
    : [
        {
          key: 'import',
          label: say('Import photos into the library'),
          hint: say('Choosing files starts the import.'),
          icon: <ImportIcon className="h-5 w-5" />,
          onSelect: choosePhotos,
        },
        {
          key: 'restore',
          label: say('Restore a backup…'),
          onSelect: () => setRestoring(true),
        },
      ]
  const header = (
    <AppHeader title={title}>
      {archiveMode ? null : small ? (
        <OverflowMenu
          label={canDo('import') ? say('New project or import photos') : say('Add')}
          trigger={{
            className: 'icon-button',
            content: <PlusIcon className="h-5 w-5" aria-hidden="true" />,
          }}
          items={[
            {
              key: 'new',
              label: say('New project'),
              icon: <FolderIcon className="h-5 w-5" />,
              shortcut: 'N',
              onSelect: openCreateModal,
            },
            ...addItems,
          ]}
        />
      ) : (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openCreateModal}
            title={say('New project (N)')}
            data-testid="new-project-button"
            className="btn btn--primary btn--compact"
          >
            <PlusIcon className="h-4 w-4" aria-hidden="true" />
            {say('New project')}
          </button>
          {canDo('import') ? (
            <OverflowMenu
              label={say('Import photos or restore a backup')}
              trigger={{
                className: showImportWord ? 'btn btn--secondary btn--compact' : 'icon-button',
                content: showImportWord ? (
                  <>
                    <ImportIcon className="h-4 w-4" aria-hidden="true" />
                    {say('Import', undefined, 'do it')}
                    <ChevronRightIcon className="h-4 w-4 rotate-90" aria-hidden="true" />
                  </>
                ) : (
                  <ImportIcon className="h-5 w-5" aria-hidden="true" />
                ),
              }}
              items={addItems}
            />
          ) : null}
        </div>
      )}
    </AppHeader>
  )

  if (welcome) return <Navigate to="/switch" state={{ welcome: true }} replace />

  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      {header}
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="page flex min-h-full flex-col">
          <PageTitle hint={apiProjects && !checking ? headerCopy : null} className="mb-4">
            {title}
          </PageTitle>
          {nothingToFilter ? null : (
            <div
              role="search"
              className="mb-4 flex max-w-2xl items-center gap-2 large-letters:flex-wrap"
            >
              <input
                ref={searchRef}
                type="search"
                value={q}
                onChange={(event) => setQ(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && search && filtered.length) onOpen(filtered[0].id)
                }}
                aria-label={say('Search projects…')}
                placeholder={say('Search projects…')}
                title={say('Search projects (/)')}
                data-testid="project-filter-search"
                className="field field--search min-w-0 flex-1 large-letters:basis-full"
              />
              <button
                ref={filterButton}
                type="button"
                onClick={(event) => setFiltersAt(event.currentTarget.getBoundingClientRect())}
                aria-haspopup="dialog"
                aria-expanded={Boolean(filtersAt)}
                aria-controls={filtersAt ? FILTERS_ID : undefined}
                className={`btn btn--secondary ${filterCount ? 'border-primary bg-surface-muted' : ''}`}
              >
                <FilterIcon className="h-4 w-4" aria-hidden="true" />
                {filterLabel}
              </button>
            </div>
          )}
          {filtersAt ? (
            <ProjectFilters
              id={FILTERS_ID}
              projects={visible}
              value={filters}
              onChange={changeFilters}
              onClear={() => setFilters(NO_PROJECT_FILTERS)}
              shown={filtered.length}
              anchorRect={filtersAt}
              onClose={closeFilters}
            />
          ) : null}
          <ActiveFilters
            triggerRef={filterButton}
            filters={activeFilters}
            summary={say('{value} of {value2}', {
              value: filtered.length,
              value2: countProjects(visible.length),
            })}
            onClear={clearAll}
            className="mb-4"
          />
          {stateBlocks}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={photoFiles()}
            aria-label={say('Photos to import')}
            className="hidden"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []).filter(isMediaFile)
              event.target.value = ''
              if (!files.length) return
              startImport(files, queryClient)
              navigate('/library')
            }}
          />
          {showLoadingSkeleton && noConnection ? (
            <NoConnection />
          ) : showLoadingSkeleton ? (
            <>
              <ListProgress label={say('Loading the projects…')} />
              <div className={TILE_GRID}>
                {Array.from({ length: isMobileLayout ? 6 : 10 }, (_, index) => (
                  <ProjectTileSkeleton key={index} />
                ))}
              </div>
            </>
          ) : (
            <div className={TILE_GRID}>
              {filtered.map((project) => (
                <PlacedProjectTile
                  key={project.id}
                  project={project}
                  here={holdsBack ? photosHere?.projects[project.id] : undefined}
                  onOpen={onOpen}
                  menuItems={menuItems(project)}
                  onContextMenu={(target, event) => {
                    const place = menuPlace(event)
                    if (place) setMenu({ place, project: target })
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </main>
      {isMobileLayout ? <BottomNav /> : null}
      {menu ? (
        <ContextMenu
          place={menu.place}
          label={say('Project')}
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
        project={projectToEdit}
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
        onRequestDelete={canDo('delete-project') ? handleRequestDelete : undefined}
      />
      <CreateModal
        open={modalOpen}
        onClose={closeCreateModal}
        onCreate={createProjectHandler}
        onRestored={(project) => openNewProject(project)}
        existingTags={allTags}
        busy={createMutation.isPending}
        error={createError}
      />
      {restoring ? (
        <RestoreDialog onClose={() => setRestoring(false)} onRestored={openNewProject} />
      ) : null}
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
