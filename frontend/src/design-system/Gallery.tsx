import { useState, type ReactNode } from 'react'
import ActionBar from '../components/ActionBar'
import ActionList from '../components/ActionList'
import ActiveFilters from '../components/ActiveFilters'
import EmptyState from '../components/EmptyState'
import NoticeBar from '../components/NoticeBar'
import { OverflowMenu } from '../components/OverflowMenu'
import ProgressState from '../components/ProgressState'
import ProjectTile, { ProjectTileSkeleton } from '../components/ProjectTile'
import SegmentedChoice from '../components/SegmentedChoice'
import Tabs from '../components/Tabs'
import StoneTrailLogo from '../components/StoneTrailLogo'
import ModalShell from '../components/modals/ModalShell'
import { SuggestionBadge } from '../features/ai/suggestions'
import StateSign from '../features/devices/StateSign'
import ScrollTimeline from '../features/hub/components/ScrollTimeline'
import { SparkIcon } from '../features/ai/SparkIcon'
import { OverlayDialog } from '../features/workspace/components/Common'
import KeyDataGrid from '../features/workspace/components/KeyDataGrid'
import { CullingBar } from '../features/workspace/components/MobileComponents'
import { PanelSection } from '../features/workspace/components/PanelSection'
import { SliderControl } from '../features/workspace/components/QuickFixSlider'
import {
  ExportIcon,
  FilterIcon,
  FolderIcon,
  ImportIcon,
  InfoIcon,
  PlusIcon,
} from '../features/workspace/components/icons'
import type { ColorTag } from '../features/workspace/types'
import type { Project } from '../features/projects/types'
import { nameDate } from '../shared/dateScale'
import LibraryIcon from '../shared/icons/LibraryIcon'
import PhotosIcon from '../shared/icons/PhotosIcon'
import SettingsIcon from '../shared/icons/SettingsIcon'
import TrashIcon from '../shared/icons/TrashIcon'
import { useTheme, type ThemePreference } from '../shared/theme'
import { COLOR_PAIRS, contrast } from './colors'

const TEXT_STYLES = [
  ['text-title', 'Title', 'Page on a desktop'],
  ['text-title2', 'Title 2', 'Page on a phone'],
  ['text-headline', 'Headline', 'Dialog, empty page'],
  ['text-subhead', 'Subhead', 'Section in a dialog'],
  ['text-body', 'Body', 'Text, buttons, fields'],
  ['text-footnote', 'Footnote', 'Help text, controls in bars'],
  ['text-caption', 'Caption', 'Second line of a tile'],
  ['text-caption2', 'Caption 2', 'Navigation, badges'],
] as const

const THEMES: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

const nothing = () => {}

const colorOf = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim()

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4 rounded-card border border-border bg-surface p-4 lg:p-6">
      <h2 className="text-title2">{title}</h2>
      {children}
    </section>
  )
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3">{children}</div>
}

function Colors() {
  // Drawn again with every theme, so the measured values belong to it.
  const { mode } = useTheme()
  return (
    <ul key={mode} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {COLOR_PAIRS.map(({ on, below, min, use }) => (
        <li
          key={on + below}
          className="rounded-item border border-border px-3 py-2"
          style={{ color: `var(${on})`, backgroundColor: `var(${below})` }}
        >
          <span className="block text-body font-semibold">{use}</span>
          <span className="block text-caption">
            {on} on {below}
          </span>
          <span className="block text-caption tabular-nums">
            {contrast(colorOf(on), colorOf(below)).toFixed(1)}, needs {min}
          </span>
        </li>
      ))}
    </ul>
  )
}

function Buttons() {
  return (
    <>
      <Row>
        <button type="button" className="btn btn--primary">
          Create project
        </button>
        <button type="button" className="btn btn--secondary">
          <ImportIcon className="h-4 w-4" aria-hidden="true" />
          Import photos
        </button>
        <button type="button" className="btn btn--plain">
          Select all
        </button>
        <button type="button" className="btn btn--primary" disabled>
          Creating…
        </button>
      </Row>
      <Row>
        <button type="button" className="btn btn--danger">
          Delete for good
        </button>
        <button type="button" className="btn btn--danger-plain">
          Move to trash
        </button>
        <button type="button" className="btn btn--ai">
          <SparkIcon className="h-3.5 w-3.5" />
          Use AI ratings
        </button>
      </Row>
      <Row>
        <button type="button" className="btn btn--secondary btn--compact">
          <FilterIcon className="h-4 w-4" aria-hidden="true" />
          Filters
          <span className="badge">2</span>
        </button>
        <button type="button" className="btn btn--secondary btn--compact">
          <ExportIcon className="h-4 w-4" aria-hidden="true" />
          Export
        </button>
        <button type="button" className="icon-button" aria-label="Info" title="Info">
          <InfoIcon className="h-5 w-5" aria-hidden="true" />
        </button>
        <OverflowMenu
          items={[
            {
              key: 'export',
              label: 'Export',
              icon: <ExportIcon />,
              shortcut: 'E',
              onSelect: nothing,
            },
            { key: 'stack', label: 'Stack RAW pairs', checked: true, onSelect: nothing },
            {
              key: 'settings',
              label: 'Settings',
              icon: <SettingsIcon />,
              separated: true,
              onSelect: nothing,
            },
          ]}
        />
      </Row>
    </>
  )
}

function Fields() {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <label className="field-label">
        Project name
        <input className="field" placeholder="For example, Summer 2026" />
      </label>
      <div>
        <label className="field-label">
          Long edge
          <input
            className="field"
            defaultValue="12"
            aria-invalid="true"
            aria-describedby="edge-error"
          />
        </label>
        <p id="edge-error" className="field-error">
          Enter a number from 256 to 8000.
        </p>
      </div>
      <label className="field-label">
        Format
        <select className="field">
          <option>JPEG</option>
          <option>TIFF</option>
        </select>
      </label>
      <label className="field-label">
        Description
        <textarea className="field resize-none" rows={2} />
      </label>
      <input
        type="search"
        aria-label="Search photos"
        className="field field--search"
        placeholder="Search name, camera, May 2024…"
      />
    </div>
  )
}

function Choices() {
  const [size, setSize] = useState('medium')
  const [tags, setTags] = useState(['Family'])
  const [on, setOn] = useState(true)
  return (
    <>
      <SegmentedChoice
        label="Thumbnails"
        name="gallery-size"
        options={[
          { value: 'small', label: 'Small' },
          { value: 'medium', label: 'Medium' },
          { value: 'large', label: 'Large' },
        ]}
        value={size}
        onChange={setSize}
      />
      <Tabs
        label="Parts"
        panelId="gallery-tabs"
        tabs={[
          { value: 'small', label: 'Light' },
          { value: 'medium', label: 'Color', changed: true },
          { value: 'large', label: 'Crop' },
        ]}
        value={size}
        onChange={setSize}
      />
      <div role="group" aria-label="Tags" className="flex flex-wrap gap-2">
        {['Family', 'Travel', 'Black and white'].map((tag) => (
          <button
            key={tag}
            type="button"
            className="chip"
            aria-pressed={tags.includes(tag)}
            onClick={() =>
              setTags(tags.includes(tag) ? tags.filter((one) => one !== tag) : [...tags, tag])
            }
          >
            {tag}
          </button>
        ))}
      </div>
      <ActiveFilters
        filters={tags.map((tag) => ({
          label: tag,
          onRemove: () => setTags(tags.filter((one) => one !== tag)),
        }))}
        summary="4 of 23 photos"
        onClear={() => setTags([])}
      />
      <label className="flex min-h-control max-w-sm items-center justify-between gap-3 text-body">
        Reachable in this network
        <input
          type="checkbox"
          role="switch"
          className="switch"
          checked={on}
          onChange={(event) => setOn(event.target.checked)}
        />
      </label>
      <label className="flex min-h-control items-center gap-2.5 text-body">
        <input type="checkbox" defaultChecked className="accent-primary" />
        Include where it was taken
      </label>
    </>
  )
}

function WaysToGoOn() {
  const [over, setOver] = useState(false)
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ActionList
        label="Where the photos come from"
        actions={[
          {
            key: 'device',
            icon: <PhotosIcon />,
            title: 'From this device',
            hint: 'Choose photos and videos to upload',
          },
          {
            key: 'folder',
            icon: <FolderIcon />,
            title: 'A whole folder',
            hint: 'With all folders in it',
          },
          {
            key: 'library',
            icon: <LibraryIcon />,
            title: 'From the library',
            hint: 'Cannot be used now',
            disabled: true,
          },
        ]}
        onSelect={nothing}
      />
      <div
        className="drop-area min-h-20"
        data-over={over || undefined}
        onDragOver={(event) => {
          event.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault()
          setOver(false)
        }}
      >
        <ImportIcon aria-hidden="true" />
        {over ? 'Drop to add the photos' : 'Drop photos, videos or folders here'}
      </div>
    </div>
  )
}

function Messages({ onNotice }: { onNotice: () => void }) {
  return (
    <>
      <div className="grid gap-3 lg:grid-cols-2">
        <p className="message">Only this computer can open Arciva.</p>
        <p className="message message--success">All photos are in your library.</p>
        <p className="message message--warning">The disk is almost full.</p>
        <p className="message message--danger">
          Could not load the photos. The server does not answer.
        </p>
      </div>
      <progress aria-label="Imported photos" max={10} value={6} />
      <ProgressState
        icon={<FolderIcon />}
        title="Reading the folder…"
        bar={
          <div
            role="progressbar"
            aria-label="Reading the folder"
            className="progress-unknown my-1"
          />
        }
        facts={
          <>
            <span>1,204 files found</span>
            <span>2026/05</span>
          </>
        }
      >
        <p className="text-body text-text-muted">Nothing is imported yet.</p>
      </ProgressState>
      <Row>
        <span className="badge">12</span>
        <span className="rounded-tile bg-[var(--accent)] p-2">
          <span className="badge badge--photo">RAW</span>
        </span>
        <span className="badge badge--ai">
          <SparkIcon className="h-2.5 w-2.5" />
          Suggestion
        </span>
        <StateSign word="Ready" tone="good" />
        <StateSign word="Paused" tone="quiet" />
        <StateSign word="Needs an update" tone="warning" />
        <SuggestionBadge suggestion={{ rating: 4, pick: true }} />
        <button type="button" className="btn btn--secondary btn--compact" onClick={onNotice}>
          Show a notice
        </button>
      </Row>
      <EmptyState
        icon={<FolderIcon />}
        title="No projects yet"
        action={{ label: 'Create project', onSelect: nothing }}
        secondAction={{ label: 'Import photos', onSelect: nothing }}
      >
        A project holds the photos of one occasion.
      </EmptyState>
    </>
  )
}

const AUGUST = Array.from({ length: 31 }, (_, day) =>
  new Date(2026, 7, 31 - day, 14, 10).toISOString()
)

/** A list of one month, long enough for the handle with the date. */
function DatedList() {
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null)
  return (
    <div className="relative col-span-2 h-44 overflow-hidden rounded-card border border-border bg-surface">
      <div ref={setScroller} className="h-full overflow-y-auto">
        {AUGUST.map((day) => (
          <p key={day} className="flex h-control items-center px-4 text-body">
            {nameDate(day, 'day').full}
          </p>
        ))}
      </div>
      {scroller ? (
        <ScrollTimeline
          scroller={scroller}
          labelAt={(top) => nameDate(AUGUST[Math.min(30, Math.floor(top / 44))], 'day')}
        />
      ) : null}
    </div>
  )
}

function Photos() {
  const [culling, setCulling] = useState({
    rating: 3 as 0 | 1 | 2 | 3 | 4 | 5,
    picked: true,
    rejected: false,
    tag: 'Green' as ColorTag,
  })
  const [exposure, setExposure] = useState(0.8)
  const [open, setOpen] = useState(true)
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="grid grid-cols-2 gap-3 self-start">
        <ProjectTile
          project={{ id: '1', title: 'Summer 2026', client: 'Family', assetCount: 128 } as Project}
          onOpen={nothing}
          onEdit={nothing}
        />
        <ProjectTileSkeleton />
        <div className="col-span-2 overflow-hidden rounded-card border border-border">
          <CullingBar
            value={culling}
            onChange={(patch) => setCulling({ ...culling, ...patch } as typeof culling)}
          />
        </div>
        <DatedList />
        <div className="col-span-2 flex justify-end gap-2 rounded-tile bg-[var(--accent)] p-3">
          <button type="button" className="btn btn--photo">
            Add to project
          </button>
          <button type="button" className="btn btn--photo px-3" aria-label="Info">
            <InfoIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="self-start overflow-hidden rounded-card border border-border">
        <PanelSection
          id="gallery-exposure"
          icon={<FilterIcon className="h-4 w-4" />}
          label="Exposure"
          open={open}
          onToggle={() => setOpen(!open)}
        >
          <SliderControl
            label="Exposure"
            value={exposure}
            min={-2}
            max={2}
            disabled={false}
            onChange={setExposure}
          />
        </PanelSection>
        <PanelSection
          id="gallery-info"
          icon={<InfoIcon className="h-4 w-4" />}
          label="Info"
          open
          onToggle={nothing}
        >
          <KeyDataGrid
            rows={[
              { label: 'Aperture', value: 'f/2.8' },
              { label: 'Shutter', value: '1/250 s' },
            ]}
          />
        </PanelSection>
      </div>
    </div>
  )
}

/** Every element of the design system, drawn by the code of the application. */
export default function Gallery() {
  const { preference, setPreference } = useTheme()
  const [dialog, setDialog] = useState<'modal' | 'overlay' | null>(null)
  const [notice, setNotice] = useState<{ message: string } | null>(null)
  const close = () => setDialog(null)
  return (
    <div className="min-h-dvh bg-surface-subtle text-text">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex min-h-bar max-w-6xl flex-wrap items-center justify-between gap-3 px-3 py-2 lg:px-6">
          <StoneTrailLogo />
          <div className="w-64">
            <SegmentedChoice
              label="Appearance"
              name="gallery-theme"
              options={THEMES}
              value={preference}
              onChange={setPreference}
            />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-4 p-3 lg:space-y-6 lg:p-6">
        <h1 className="text-title">Design system</h1>
        <Part title="Text">
          <ul className="space-y-2">
            {TEXT_STYLES.map(([style, name, use]) => (
              <li key={style} className="flex flex-wrap items-baseline gap-x-4">
                <span className={`w-28 ${style}`}>{name}</span>
                <span className="text-caption text-text-muted">
                  {style} · {use}
                </span>
              </li>
            ))}
          </ul>
        </Part>
        <Part title="Buttons">
          <Buttons />
        </Part>
        <Part title="Fields">
          <Fields />
        </Part>
        <Part title="Choices">
          <Choices />
        </Part>
        <Part title="Ways to go on">
          <WaysToGoOn />
        </Part>
        <Part title="Messages">
          <Messages onNotice={() => setNotice({ message: '3 photos moved to the trash.' })} />
        </Part>
        <Part title="Photos and editing">
          <Photos />
        </Part>
        <Part title="Dialogs and bars">
          <Row>
            <button type="button" className="btn btn--secondary" onClick={() => setDialog('modal')}>
              Open a dialog
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => setDialog('overlay')}
            >
              Open a small dialog
            </button>
          </Row>
          <ActionBar
            rail={false}
            disabled={false}
            actions={[
              {
                key: 'add',
                label: 'Add to project',
                shortLabel: 'Add',
                icon: <PlusIcon className="h-5 w-5" />,
                onSelect: nothing,
              },
              {
                key: 'export',
                label: 'Export',
                icon: <ExportIcon className="h-5 w-5" />,
                onSelect: nothing,
              },
              {
                key: 'trash',
                label: 'Move to trash',
                shortLabel: 'Trash',
                icon: <TrashIcon className="h-5 w-5" />,
                onSelect: nothing,
                danger: true,
              },
            ]}
          />
        </Part>
        <Part title="Shapes and shadows">
          <Row>
            <span className="rounded-tile border border-border p-4 text-caption">tile</span>
            <span className="rounded-item border border-border p-4 text-caption">item</span>
            <span className="rounded-card border border-border p-4 text-caption">card</span>
            <span className="rounded-dialog border border-border p-4 text-caption">dialog</span>
            <span className="rounded-card p-4 text-caption shadow-raised">raised</span>
            <span className="rounded-card p-4 text-caption shadow-popover">popover</span>
            <span className="rounded-card p-4 text-caption shadow-dialog">dialog</span>
          </Row>
        </Part>
        <Part title="Colors">
          <Colors />
        </Part>
      </main>
      {dialog === 'modal' ? (
        <ModalShell title="New project" onClose={close} onPrimary={close} primaryLabel="Create">
          <label className="field-label">
            Project name
            <input className="field" autoFocus />
          </label>
        </ModalShell>
      ) : null}
      {dialog === 'overlay' ? (
        <OverlayDialog title="Filters" onClose={close}>
          <p className="text-body">Closes with Escape and with a tap beside it.</p>
        </OverlayDialog>
      ) : null}
      {notice ? (
        <NoticeBar notice={notice} onUndo={nothing} onClose={() => setNotice(null)} />
      ) : null}
    </div>
  )
}
