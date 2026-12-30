import { useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import ActionBar from '../components/ActionBar'
import { MASK_NAMES } from '../features/workspace/layers/layerState'
import { LineIcon, MASK_PATHS } from '../features/workspace/components/maskIcons'
import ActionList from '../components/ActionList'
import ThumbnailSize from '../components/ThumbnailSize'
import ActiveFilters from '../components/ActiveFilters'
import CommandToCopy from '../components/CommandToCopy'
import Disclosure from '../components/Disclosure'
import DeleteQuestion from '../components/DeleteQuestion'
import RecoveryExample from './RecoveryExample'
import Field from '../components/Field'
import CopyButton from '../components/CopyButton'
import HelpLink from '../components/HelpLink'
import List, { ListRow } from '../components/List'
import Loading from '../components/Loading'
import NoConnection from '../components/NoConnection'
import NoticeBar from '../components/NoticeBar'
import OptionCards from '../components/OptionCards'
import { OverflowMenu } from '../components/OverflowMenu'
import ProgressState from '../components/ProgressState'
import { PhotoArea } from '../shared/components/GridPicture'
import ProjectTile, { ProjectTileSkeleton } from '../components/ProjectTile'
import Section from '../components/Section'
import SectionNav from '../components/SectionNav'
import SegmentedChoice from '../components/SegmentedChoice'
import ViewSegments from '../components/ViewSegments'
import PhotoSteps from '../components/PhotoSteps'
import StateSign from '../components/StateSign'
import { SelectButton } from '../components/SelectMark'
import { SelectedCount } from '../components/SelectedPhotos'
import Tabs from '../components/Tabs'
import { WorkFailed, WorkMessage } from '../components/WorkMessage'
import StoneTrailLogo from '../components/StoneTrailLogo'
import SwitchRow from '../components/SwitchRow'
import TurnIcon from '../components/TurnIcon'
import UprightIcon from '../components/UprightIcon'
import ModalShell from '../components/modals/ModalShell'
import { DiscardBadge } from '../features/ai/discard'
import { SuggestionBadge } from '../features/ai/suggestions'
import ProgressButton, { type ProgressSign } from '../features/hub/components/ProgressButton'
import ImportBar from '../features/hub/components/ImportBar'
import ScrollTimeline from '../features/hub/components/ScrollTimeline'
import { AiMark } from '../features/ai/AiMark'
import FilterDialog from '../components/FilterDialog'
import { CountBadge } from '../features/workspace/components/Common'
import KeyDataGrid from '../features/workspace/components/KeyDataGrid'
import { CullingBar } from '../features/workspace/components/MobileComponents'
import { PanelSection } from '../features/workspace/components/PanelSection'
import { SliderControl } from '../features/workspace/components/QuickFixSlider'
import {
  ChevronLeftIcon,
  CloseIcon,
  ExportIcon,
  FilterIcon,
  FolderIcon,
  ImportIcon,
  InfoIcon,
  PlusIcon,
} from '../features/workspace/components/icons'
import type { ColorTag } from '../features/workspace/types'
import type { Project } from '../features/projects/types'
import { countPhotos } from '../shared/countPhotos'
import {
  formatBytes,
  formatCount,
  formatDate,
  formatDateTime,
  formatDecimal,
  formatDuration,
  formatMonthYear,
  formatNumber,
  formatPercent,
  formatSize,
  timeLeft,
} from '../shared/format'
import { nameDate } from '../shared/dateScale'
import { t } from '../shared/i18n'
import LibraryIcon from '../shared/icons/LibraryIcon'
import LinkIcon from '../shared/icons/LinkIcon'
import PhotosIcon from '../shared/icons/PhotosIcon'
import TrashIcon from '../shared/icons/TrashIcon'
import { useTheme, type ThemePreference } from '../shared/theme'
import { GalleryIntro, GalleryPhoto } from '../visitor/GalleryIntro'
import coast from './coast.svg'
import { COLOR_PAIRS, contrast } from './colors'
import ControlExample from './ControlExample'
import RuleFinder, { ExampleRules } from './RuleFinder'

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

const RINGS: { sign: ProgressSign; text: string; unit: string }[] = [
  { sign: 'running', text: '28', unit: 'left' },
  { sign: 'paused', text: '28', unit: 'paused' },
  { sign: 'trouble', text: '2', unit: 'not imported' },
  { sign: 'done', text: '40', unit: 'imported' },
]

const THEMES: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

/** In the language of whoever looks at the gallery, as in the application. */
const FORMATS: [string, string][] = [
  ['formatNumber', formatNumber(1234)],
  ['countPhotos', countPhotos(1234)],
  ['formatCount', formatCount(1234)],
  ['formatDecimal', formatDecimal(2.5, 1)],
  [
    'formatBytes',
    [5.25 * 1024 ** 2, 271 * 1024 ** 3, 1.5 * 1024 ** 4].map(formatBytes).join(' · '),
  ],
  ['formatDate', formatDate('2026-12-26T11:33:00')],
  ['formatDateTime', formatDateTime('2026-12-26T11:33:00')],
  ['formatMonthYear', formatMonthYear('2026-12-26T11:33:00')],
  ['formatPercent', formatPercent(0.429)],
  ['timeLeft', timeLeft(300)],
  ['formatDuration', formatDuration(65)],
  ['formatSize', formatSize(6000, 4000)],
]

const nothing = () => {}

// ThemeProvider applies data-theme after rendering. Measure the colors once it is on the page.
const watchTheme = (changed: () => void) => {
  const observer = new MutationObserver(changed)
  observer.observe(document.documentElement, { attributeFilter: ['data-theme'] })
  return () => observer.disconnect()
}

/** A part of the gallery, with the numbers of its rules in docs/design-system/rules.md. */
function Part({ title, rules, children }: { title: string; rules: string; children: ReactNode }) {
  return (
    <section
      id={title.toLowerCase().replaceAll(' ', '-')}
      className="space-y-4 border-t border-border pt-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-title2">{title}</h2>
        <ExampleRules references={rules} />
      </div>
      {children}
    </section>
  )
}

/** Which form a choice has, with the case it is for. */
function Case({ when, children }: { when: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <p className="text-footnote text-text-muted">{when}</p>
      {children}
    </div>
  )
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3">{children}</div>
}

function Colors() {
  const mode = useSyncExternalStore(watchTheme, () => document.documentElement.dataset.theme)
  const style = getComputedStyle(document.documentElement)
  const colorOf = (name: string) => style.getPropertyValue(name).trim()
  return (
    <ul key={mode} className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {COLOR_PAIRS.map(({ on, below, min, use }) => (
        <li
          key={on + below}
          className="rounded-item border border-border px-3 py-2"
          style={
            min === 4.5 ? { color: `var(${on})`, backgroundColor: `var(${below})` } : undefined
          }
        >
          {min === 3 && (
            <div className="mb-2 rounded-item p-2" style={{ backgroundColor: `var(${below})` }}>
              <div className="h-1.5 rounded-full" style={{ backgroundColor: `var(${on})` }} />
            </div>
          )}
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
      <Case when="On a page, fill the main action. Keep the others outlined or plain.">
        <Row>
          <button type="button" className="btn btn--primary">
            Create project
          </button>
          <button type="button" className="btn btn--secondary">
            <ImportIcon className="h-4 w-4" aria-hidden="true" />
            Import photos into the library
          </button>
          <button type="button" className="btn btn--plain">
            Select all
          </button>
        </Row>
      </Case>
      <Case when="While the same action is in progress">
        <button type="button" className="btn btn--primary" disabled>
          Creating…
        </button>
      </Case>
      <Case when="In a dialog footer, reserve the filled red button for the final confirmation.">
        <Row>
          <button type="button" className="btn btn--secondary">
            Cancel
          </button>
          <button type="button" className="btn btn--danger">
            Delete for good
          </button>
        </Row>
      </Case>
      <Case when="In a bar, keep the same height for actions and the menu.">
        <div className="wide-bar flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn--secondary btn--compact">
            <FilterIcon className="h-4 w-4" aria-hidden="true" />
            Filters
            <span className="badge">2</span>
          </button>
          <button type="button" className="btn btn--ai btn--compact">
            <AiMark className="h-3.5 w-3.5" />
            Use AI ratings
          </button>
          <OverflowMenu
            items={[
              { key: 'info', label: 'Info', icon: <InfoIcon />, shortcut: 'I', onSelect: nothing },
              {
                key: 'trash',
                label: 'Move to trash',
                icon: <TrashIcon />,
                danger: true,
                onSelect: nothing,
              },
            ]}
          />
        </div>
      </Case>
      <Case when="On the dark viewer bar, back at the top left. A presentation ends with “Close”">
        <div className="flex w-fit max-w-full flex-wrap items-center gap-3 rounded-card bg-photo-backdrop p-3">
          <button
            type="button"
            className="icon-button icon-button--photo"
            aria-label="Back to the groups"
            title="Back to the groups"
          >
            <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
          </button>
          <button type="button" className="btn btn--photo">
            Close
          </button>
        </div>
      </Case>
      <Case when="The “×” of a notice or of news: round, without a border">
        <button
          type="button"
          className="icon-button icon-button--plain"
          aria-label="Close message"
          title="Close message"
        >
          <CloseIcon className="h-5 w-5" aria-hidden="true" />
        </button>
      </Case>
      <Case when="News above the page: the answer is outlined, a second choice plain, none is filled">
        <Row>
          <button type="button" className="btn btn--plain btn--compact">
            Look at the devices
          </button>
          <button type="button" className="btn btn--secondary btn--compact">
            That was me
          </button>
        </Row>
      </Case>
      <Case when="Deleting for good where no dialog asks: in a panel, or in the list of a dialog">
        <div className="max-w-sm">
          <DeleteQuestion deleteLabel="Delete" onDelete={nothing} onKeep={nothing} noFocus>
            “Warm evening” will be deleted for good.
          </DeleteQuestion>
        </div>
      </Case>
    </>
  )
}

function Fields() {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Field label="Project name">
        {(field) => <input {...field} placeholder="For example, Summer 2026" />}
      </Field>
      <Field label="Long edge" hint="In pixels." error="Enter a number from 256 to 8000.">
        {(field) => <input {...field} defaultValue="12" inputMode="numeric" />}
      </Field>
      <Field label="Format">
        {(field) => (
          <select {...field}>
            <option>4:5 for social media</option>
            <option>1:1 for social media</option>
            <option>10 × 15 cm</option>
            <option>A4, portrait</option>
            <option>A4, landscape</option>
          </select>
        )}
      </Field>
      <Field label="Lens, in a bar or a panel for the mouse">
        {(field) => (
          <select {...field} className="field field--compact">
            <option>All lenses</option>
            <option>23 mm F2</option>
            <option>35 mm F1.4</option>
            <option>56 mm F1.2</option>
            <option>90 mm F2</option>
          </select>
        )}
      </Field>
      <Field label="Description">
        {(field) => <textarea {...field} className="field resize-none" rows={2} />}
      </Field>
      <input
        type="search"
        aria-label="Search photos"
        className="field field--search self-start"
        placeholder="Search name, camera, May 2024…"
      />
      <p className="text-body">
        A link in a sentence: <HelpLink to="homeStorage">Read how</HelpLink>
      </p>
      <p className="message message--danger">
        What is wrong with the whole form stands above its buttons.
      </p>
      <div>
        <HelpLink to="homeStorage" button>
          A link that stands alone
        </HelpLink>
      </div>
    </div>
  )
}

function Choices() {
  const [size, setSize] = useState('medium')
  const panels = { light: 'Exposure', color: 'White balance', crop: 'Aspect ratio' }
  const [part, setPart] = useState<keyof typeof panels>('color')
  const [width, setWidth] = useState(220)
  const firstTag = useRef<HTMLButtonElement>(null)
  const [tags, setTags] = useState(['Family'])
  const [on, setOn] = useState(true)
  return (
    <>
      <SegmentedChoice
        label="Thumbnails"
        name="gallery-size"
        wraps
        options={[
          { value: 'small', label: 'Small' },
          { value: 'medium', label: 'Medium' },
          { value: 'large', label: 'Large' },
        ]}
        value={size}
        onChange={setSize}
      />
      <ThumbnailSize value={width} min={220} max={380} initial={220} onChange={setWidth} />
      <Tabs
        label="Parts"
        panelId="gallery-tabs"
        tabs={[
          { value: 'light', label: 'Light' },
          { value: 'color', label: 'Color', changed: true },
          { value: 'crop', label: 'Crop' },
        ]}
        value={part}
        onChange={setPart}
      />
      <p role="tabpanel" id="gallery-tabs" aria-labelledby={`tab-${part}`} className="text-body">
        {panels[part]}
      </p>
      <div role="group" aria-label="Tags" className="flex flex-wrap gap-2">
        {['Family', 'Travel', 'Black and white'].map((tag) => (
          <button
            key={tag}
            ref={tag === 'Family' ? firstTag : undefined}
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
        triggerRef={firstTag}
        filters={tags.map((tag) => ({
          label: tag,
          onRemove: () => setTags(tags.filter((one) => one !== tag)),
        }))}
        summary={`${[23, 8, 4, 1][tags.length]} of 23 photos`}
        onClear={() => setTags([])}
      />
      <SwitchRow
        label="Reachable in this network"
        hint="Other devices at home can open Arciva."
        checked={on}
        onChange={setOn}
      />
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
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <ActionList
        tiles
        label="What to edit"
        actions={(['image', 'brush', 'linear', 'radial'] as const).map((type) => ({
          key: type,
          icon: <LineIcon path={MASK_PATHS[type]} />,
          title: MASK_NAMES[type],
          hint: 'More than five of them',
        }))}
        onSelect={() => undefined}
      />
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

const PURPOSES = [
  ['web', 'For the web', 'JPEG, 2048 px, without the place'],
  ['print', 'For printing', 'TIFF in full size'],
  ['archive', 'For the archive', 'The original with its edits'],
] as const

/** One of several: the same choice never has two forms. */
function OneOfSeveral() {
  const [view, setView] = useState('grid')
  const [defaultView, setDefaultView] = useState('grid')
  const views = [
    { value: 'grid', label: 'Grid' },
    { value: 'list', label: 'List' },
  ]
  const [purpose, setPurpose] = useState('web')
  const [seconds, setSeconds] = useState('5 s')
  const [format, setFormat] = useState('4:5')
  return (
    <div className="grid grid-cols-1 gap-6 large-letters:[&_fieldset>div]:grid-cols-1 lg:grid-cols-3">
      <Case when="Another view of the same, in a bar">
        <ViewSegments label="View" options={views} value={view} onChange={setView} />
      </Case>
      <Case when="2 to 4 with short names: segments">
        <SegmentedChoice
          label="Default view"
          labelled
          name="gallery-default-view"
          options={views}
          value={defaultView}
          onChange={setDefaultView}
        />
        <SegmentedChoice
          label="With a label above, and one that is not possible now"
          labelled
          name="gallery-several"
          wraps
          options={[
            { value: 'series', label: 'One image each' },
            { value: 'collage', label: 'Collage', disabled: true },
          ]}
          value="series"
          onChange={() => {}}
        />
        <SegmentedChoice
          label="Disabled while something runs"
          labelled
          name="gallery-running"
          options={[
            { value: 'jpeg', label: 'JPEG' },
            { value: 'png', label: 'PNG' },
            { value: 'pdf', label: 'PDF' },
          ]}
          value="png"
          disabled
          onChange={() => {}}
        />
        <div className="rounded-card bg-photo-fullscreen p-3 large-letters:[&>div]:grid-flow-row large-letters:[&>div]:grid-cols-2 large-letters:[&>div]:rounded-card">
          <SegmentedChoice
            label="Time for each photo"
            name="gallery-seconds"
            options={['3 s', '5 s', '10 s', '20 s'].map((value) => ({ value, label: value }))}
            value={seconds}
            onPhoto
            onChange={setSeconds}
          />
        </div>
      </Case>
      <Case when="3 to 6 that need a second line: option cards">
        <OptionCards
          legend="Purpose"
          legendHidden
          name="gallery-purpose"
          options={PURPOSES.map(([value, title, text]) => ({ value, title, text }))}
          value={purpose}
          onChange={setPurpose}
        />
        <OptionCards
          legend="Format, in a narrow column"
          name="gallery-format"
          options={[
            { value: '4:5', title: 'Portrait', text: '4:5' },
            { value: '1:1', title: 'Square', text: '1:1' },
            { value: '9:16', title: 'Story', text: '9:16' },
          ]}
          value={format}
          dense
          onChange={setFormat}
        />
      </Case>
      <Case when="One of many: the list of the browser">
        <Field label="Camera">
          {(field) => (
            <select {...field}>
              <option>All cameras</option>
              <option>X-E3</option>
              <option>X-T5</option>
              <option>X100V</option>
              <option>X-Pro3</option>
            </select>
          )}
        </Field>
      </Case>
    </div>
  )
}

/** A dialog or card with several parts: every part has the same structure. */
function Sections() {
  const [updates, setUpdates] = useState(true)
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div>
        <SectionNav
          label="Parts of the example"
          sections={[
            { id: 'gallery-part-general', label: 'General' },
            { id: 'gallery-part-account', label: 'Account' },
          ]}
        />
        <div id="gallery-part-general" className="pt-4">
          <Section
            title="Updates"
            hint="One sentence below the title says what the section is for."
          >
            <SwitchRow
              label="Look for new versions"
              hint="Works at once, so it is a switch."
              checked={updates}
              onChange={setUpdates}
            />
          </Section>
          <Section title="Account" hint="A line and 24 px stand above every section but the first.">
            <Section title="Second factor" hint="A section in a section is a subtitle.">
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" className="btn btn--secondary">
                  Turn on second factor…
                </button>
                <StateSign word="Off" tone="quiet" />
              </div>
            </Section>
            <CommandToCopy command="fly auth whoami" />
            <Disclosure title="Recent activity">
              <List bare empty="Nothing in the last 180 days." />
            </Disclosure>
          </Section>
        </div>
      </div>
      <div
        id="gallery-part-account"
        className="space-y-3 large-letters:[&_li>div]:flex-col large-letters:[&_li>div]:items-stretch"
      >
        <List label="Devices">
          <ListRow
            title="Firefox on Linux"
            badges={<span className="badge badge--news">New</span>}
            detail="Last used today · One action is a quiet button"
            actions={[{ key: 'out', label: 'Log out', danger: true, onSelect: nothing }]}
          />
          <ListRow
            title="anna@example.com"
            badges={<span className="badge">Locked</span>}
            detail="12 GB · More than one action is a menu"
            actions={[
              { key: 'password', label: 'Set password…', onSelect: nothing },
              { key: 'unlock', label: 'Unlock account…', onSelect: nothing },
              {
                key: 'delete',
                label: 'Delete account…',
                icon: <TrashIcon />,
                danger: true,
                onSelect: nothing,
              },
            ]}
          />
          <ListRow title="Safari on iPhone" detail="This device" />
        </List>
        <List empty="An empty list is a sentence in the same box." />
        <Section
          page
          title="On a page"
          hint="The title is larger, and the one action stands beside it."
          side={
            <button type="button" className="btn btn--secondary">
              Connect a computer
            </button>
          }
        >
          <List label="Projects">
            <ListRow
              title="Summer"
              onOpen={nothing}
              media={<span className="h-10 w-10 rounded-tile bg-surface-muted" />}
            />
            <ListRow
              title="Winter"
              detail="The photos are in it already"
              onOpen={nothing}
              disabled
            />
            <ListRow
              title="Evening"
              detail="Anna · 3:20"
              choice={
                <input type="radio" name="gallery-row" defaultChecked className="accent-primary" />
              }
              actions={[{ key: 'delete', label: 'Delete', danger: true, onSelect: nothing }]}
            />
          </List>
        </Section>
      </div>
    </div>
  )
}

function Messages({ onNotice }: { onNotice: () => void }) {
  const [since] = useState(() => Date.now() - 4000)
  return (
    <>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <p className="message">Only this computer can open Arciva.</p>
        <p className="message message--success">All photos are in your library.</p>
        <p className="message message--warning">The disk is almost full.</p>
        <p className="message message--danger">The photo could not be saved.</p>
      </div>
      <Case when="A command for a terminal">
        <Command />
      </Case>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Case when="Known length: a bar, with the numbers in words">
          <p className="text-body font-semibold">Importing the photos…</p>
          <progress aria-label="Imported photos" max={10} value={6} />
          <p className="text-footnote text-text-muted">6 of 10</p>
        </Case>
        <Case when="Unknown length: a word, and a number that rises">
          <p role="status" className="text-body">
            Reading the folder… 1,204 files found
          </p>
          <div role="progressbar" aria-label="Reading the folder" className="progress-unknown" />
        </Case>
        <Case when="Work that fills an empty page or dialog">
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
        </Case>
        <Case when="Work at one place, which somebody waits for: beside that place">
          <div className="flex flex-wrap gap-3 rounded-tile bg-[var(--accent)] p-3">
            <WorkMessage title="Removing the object…" since={since} onCancel={nothing} />
            <WorkMessage
              title="Finding the object…"
              since={since}
              loaded={0.42}
              waiting={1}
              onCancel={nothing}
            />
            <WorkFailed message="Removing did not work." onRetry={nothing} onClose={nothing} />
          </div>
        </Case>
        <Case when="A page or list loads: one sentence where the content will be">
          <Loading>Loading the galleries…</Loading>
        </Case>
        <Case when="Only part of a panel needs the connection">
          <NoConnection inlineHint="Your looks will load automatically when you are back online." />
        </Case>
        <Case when="Selected: border and tick. Its number is always in sight">
          <Row>
            {[true, false].map((selected) => (
              <span
                key={String(selected)}
                className={`relative h-20 w-20 rounded-tile bg-[var(--accent)] ${selected ? 'ring-2 ring-primary' : ''}`}
              >
                <SelectButton
                  name={selected ? 'a.jpg' : 'b.jpg'}
                  selected={selected}
                  alwaysVisible
                  onClick={nothing}
                />
              </span>
            ))}
            <SelectedCount count={1} />
          </Row>
        </Case>
      </div>
      {/* The mark of the AI, at the sizes it is used in. */}
      <Row>
        {['h-2.5 w-2.5', 'h-3 w-3', 'h-4 w-4', 'h-5 w-5', 'h-8 w-8'].map((size) => (
          <span key={size} className="text-ai" title={size}>
            <AiMark className={size} />
          </span>
        ))}
      </Row>
      <Row>
        <CountBadge count={1234} />
        <span className="badge">You</span>
        <span className="badge badge--news">New</span>
        <span className="rounded-tile bg-[var(--accent)] p-2">
          <span className="badge badge--photo">RAW</span>
        </span>
        <span className="badge badge--ai">
          <AiMark className="h-2.5 w-2.5" />
          Suggestion
        </span>
        <StateSign word="Ready" tone="good" />
        <StateSign word="Paused" tone="quiet" />
        <StateSign word="Needs an update" tone="warning" />
        <SuggestionBadge suggestion={{ rating: 4, pick: true }} />
        <DiscardBadge />
        <button type="button" className="btn btn--secondary btn--compact" onClick={onNotice}>
          Show a notice
        </button>
      </Row>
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
    <div className="relative col-span-full h-44 overflow-hidden rounded-card border border-border bg-surface">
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

// Both slider examples share the narrow card. Leave room for the reset and value buttons
// on touch screens and put the track below them when the letters fill the row.
const SLIDER_EXAMPLES = [
  'pointer-coarse:[&_.touch-compact]:min-h-control pointer-coarse:[&_.touch-compact]:min-w-control',
  'pointer-coarse:[&_.touch-compact]:justify-center',
  'pointer-coarse:[&>div>div:first-child]:h-auto [&>div>div:first-child]:flex-wrap',
  '[&_.slider-line]:grid-cols-[auto_minmax(0,1fr)_auto]',
  'large-letters:[&_.slider-line]:block large-letters:[&_.slider-line]:h-auto',
].join(' ')

function Photos() {
  const [index, setIndex] = useState(3)
  const [culling, setCulling] = useState({
    rating: 0 as 0 | 1 | 2 | 3 | 4 | 5,
    picked: false,
    rejected: false,
    tag: 'Green' as ColorTag,
  })
  const [exposure, setExposure] = useState(0.8)
  const [tool, setTool] = useState<keyof typeof MASK_PATHS>('brush')
  const [info, setInfo] = useState(true)
  const [open, setOpen] = useState(true)
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="grid grid-cols-2 gap-3 self-start large-letters:grid-cols-1">
        <ProjectTile
          project={{ id: '1', title: 'Summer 2026', client: 'Family', assetCount: 128 } as Project}
          onOpen={nothing}
          menuItems={[]}
        />
        <ProjectTileSkeleton />
        {[1.5, 0.75].map((ratio) => (
          <div key={ratio} className="relative aspect-square border border-border bg-surface-muted">
            <PhotoArea ratio={ratio} />
          </div>
        ))}
        <div className="col-span-full overflow-hidden rounded-card border border-border">
          <CullingBar
            value={culling}
            suggestion={
              culling.rating || culling.picked || culling.rejected
                ? null
                : { rating: 4, pick: true }
            }
            onUseSuggestion={() => setCulling({ ...culling, rating: 4, picked: true })}
            position={t('{value} of {value2}', { value: index + 1, value2: 23 })}
            photoSteps={<PhotoSteps index={index} count={23} onChange={setIndex} />}
            onChange={(patch) => setCulling({ ...culling, ...patch } as typeof culling)}
          />
        </div>
        <DatedList />
        <div className="col-span-full flex flex-wrap justify-end gap-2 rounded-tile bg-photo-ground p-3">
          <button type="button" className="btn btn--photo">
            Add to project
          </button>
          <button
            type="button"
            className="icon-button icon-button--photo"
            aria-label="Info"
            title="Info"
          >
            <InfoIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="touch-panel @container self-start overflow-hidden rounded-card border border-border large-letters:[&_dt]:w-auto">
        <PanelSection
          id="gallery-exposure"
          icon={<FilterIcon className="h-4 w-4" />}
          label="Exposure"
          open={open}
          onToggle={() => setOpen(!open)}
        >
          <div className={SLIDER_EXAMPLES}>
            <SliderControl
              label="Exposure"
              value={exposure}
              min={-2}
              max={2}
              disabled={false}
              onChange={setExposure}
            />
            <SliderControl
              inline
              label="In one line"
              value={exposure}
              min={-2}
              max={2}
              disabled={false}
              onChange={setExposure}
            />
          </div>
          <div className="grid grid-cols-2 gap-0.5 @min-[16rem]:grid-cols-4">
            {(['brush', 'linear', 'radial', 'color'] as const).map((type) => (
              <button
                key={type}
                type="button"
                aria-pressed={type === tool}
                onClick={() => setTool(type)}
                className="tool-button"
              >
                <LineIcon path={MASK_PATHS[type]} />
                {MASK_NAMES[type]}
              </button>
            ))}
          </div>
        </PanelSection>
        <PanelSection
          id="gallery-info"
          icon={<InfoIcon className="h-4 w-4" />}
          label="Info"
          open={info}
          onToggle={() => setInfo(!info)}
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

/** Local illustration and local state, so this example needs no gallery link. */
function VisitorExample() {
  const [chosen, setChosen] = useState(false)
  const [open, setOpen] = useState(false)
  const photo = { number: 1, version: 1, width: 1000, height: 1500, stars: 0, chosen }
  return (
    <GalleryIntro
      heading="h3"
      gallery={{
        title: 'The coast',
        sender: 'Studio',
        ends_at: null,
        text: 'Thank you for the evening by the sea.',
        photos: [photo],
      }}
      photo={
        <GalleryPhoto
          src={coast}
          photo={photo}
          featured
          comments={0}
          selectable
          locked={false}
          selecting={false}
          onToggle={() => setChosen(!chosen)}
          onOpen={() => setOpen(true)}
        />
      }
    >
      <p className="text-body" role="status">
        {chosen ? '1 of 1 selected' : '0 of 1 selected'}
      </p>
      {open ? (
        <ModalShell title="The coast" onClose={() => setOpen(false)} done>
          <img
            src={coast}
            alt="Sunset on the coast"
            className="max-h-[70dvh] w-full object-contain"
          />
        </ModalShell>
      ) : null}
    </GalleryIntro>
  )
}

function Command() {
  const shown = useRef<HTMLElement>(null)
  const text = 'fly tokens create org --org personal --expiry 1h'
  return (
    <div className="space-y-2">
      <pre className="command">
        <code ref={shown}>{text}</code>
      </pre>
      <CopyButton text={text} shown={shown} label="Copy command" />
    </div>
  )
}

/** Every element of the design system, drawn by the code of the application. */
export default function Gallery() {
  const { preference, setPreference } = useTheme()
  const [dialog, setDialog] = useState<'modal' | 'overlay' | 'done' | null>(null)
  const [notice, setNotice] = useState<{ message: string } | null>(null)
  const close = () => setDialog(null)
  return (
    <div className="min-h-dvh bg-surface-subtle text-text">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex min-h-bar max-w-6xl flex-wrap items-center justify-between gap-3 px-3 py-2 lg:px-6">
          <StoneTrailLogo />
          <div className="w-64 max-w-full">
            <SegmentedChoice
              label="Appearance"
              name="gallery-theme"
              wraps
              options={THEMES}
              value={preference}
              onChange={setPreference}
            />
          </div>
        </div>
      </header>
      <main className="touch-panel mx-auto max-w-6xl space-y-6 px-4 py-6 wrap-anywhere large-letters:px-1 lg:space-y-8 lg:p-6">
        <div className="space-y-3">
          <h1 className="text-title">Design system</h1>
          <RuleFinder />
          <nav aria-label="Examples" className="flex flex-wrap gap-x-4">
            {[
              'Choose a control',
              'Finding missing content',
              'Buttons',
              'Fields',
              'One of several',
              'Sections and lists',
              'Visitor gallery',
              'Dialogs and bars',
              'Colors',
            ].map((title) => (
              <a
                key={title}
                className="inline-flex min-h-control items-center text-body font-semibold underline underline-offset-4 focus-visible:outline-focus"
                href={`#${title.toLowerCase().replaceAll(' ', '-')}`}
              >
                {title}
              </a>
            ))}
          </nav>
        </div>
        <Part title="Choose a control" rules="BTN-9, MENU-5, MENU-12, LIST-3, FORM-20">
          <ControlExample />
        </Part>
        <div id="recovery">
          <Part
            title="Finding missing content"
            rules="BUILD-6, FB-12, FB-16, FB-18 to FB-20, KEY-13"
          >
            <RecoveryExample />
          </Part>
        </div>
        <Part title="Text" rules="TEXT-1 to TEXT-4">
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
        <Part title="Dates and numbers" rules="WORD-6, WORD-9, WORD-11">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
            {FORMATS.map(([name, value]) => (
              <div key={name} className="flex flex-wrap items-baseline justify-between gap-x-3">
                <dt className="text-caption text-text-muted">{name}</dt>
                <dd className="text-body tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </Part>
        <Part title="Buttons" rules="BTN-1 to BTN-13, MENU-1 to MENU-12">
          <Buttons />
        </Part>
        <Part title="Fields" rules="FORM-1 to FORM-4, FORM-15, FORM-16, SHAPE-1, KEY-8, COL-4">
          <Fields />
        </Part>
        <Part title="One of several" rules="FORM-4 to FORM-6, FORM-9, SPACE-2">
          <OneOfSeveral />
        </Part>
        <Part title="Choices" rules="FORM-5 to FORM-10, FORM-13, SPACE-2, KEY-13">
          <Choices />
        </Part>
        <Part title="Ways to go on" rules="BUILD-1">
          <WaysToGoOn />
        </Part>
        <Part title="Sections and lists" rules="LAY-15, LAY-16, NAV-7, BTN-11, FORM-12, LIST-6">
          <Sections />
        </Part>
        <Part title="Messages and states" rules="FB-2 to FB-17, SEL-4, SEL-8">
          <Messages onNotice={() => setNotice({ message: '3 photos moved to the trash.' })} />
        </Part>
        <Part
          title="Photos and editing"
          rules="PHOTO-6, PHOTO-8, PHOTO-9, EDIT-1 to EDIT-4, FORM-14, KEY-8, COL-4"
        >
          <Photos />
        </Part>
        <Part title="Visitor gallery" rules="PHOTO-12, P1, BTN-1, FB-12">
          <VisitorExample />
        </Part>
        <Part title="Dialogs and bars" rules="DLG-5 to DLG-8, DLG-10, SEL-7">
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
            <button type="button" className="btn btn--secondary" onClick={() => setDialog('done')}>
              Open a dialog that saves itself
            </button>
          </Row>
          <Row>
            {RINGS.map(({ sign, text, unit }) => (
              <ProgressButton
                key={sign}
                sign={sign}
                percent={sign === 'done' ? 100 : 30}
                text={text}
                unit={unit}
                label={`${text} photos ${unit}`}
                name="Import"
              >
                {() => (
                  <div className="space-y-1">
                    <p className="text-subhead">
                      {text} photos {unit}
                    </p>
                    <ImportBar percent={30} label="Uploaded photos" />
                    <p className="text-caption text-text-muted">
                      The import continues while this is closed.
                    </p>
                  </div>
                )}
              </ProgressButton>
            ))}
          </Row>
          <ActionBar
            rail={false}
            disabled={false}
            menu={{
              label: 'Turn',
              icon: <TurnIcon className="h-5 w-5" />,
              items: [
                { key: 'left', label: 'Turn left', icon: <TurnIcon left />, onSelect: nothing },
                { key: 'right', label: 'Turn right', icon: <TurnIcon />, onSelect: nothing },
                { key: 'upright', label: 'Turn upright', icon: <UprightIcon />, onSelect: nothing },
              ],
            }}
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
                key: 'share-gallery',
                label: 'Share gallery',
                icon: <LinkIcon className="h-5 w-5" />,
                onSelect: nothing,
                more: true,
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
        <Part title="Shapes and shadows" rules="SHAPE-1 to SHAPE-3">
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
        <Part title="Colors" rules="COL-1 to COL-5, KEY-8">
          <Colors />
        </Part>
      </main>
      {dialog === 'modal' ? (
        <ModalShell title="New project" onClose={close} onPrimary={close} primaryLabel="Create">
          <Field label="Project name">{(field) => <input {...field} autoFocus />}</Field>
        </ModalShell>
      ) : null}
      {dialog === 'done' ? (
        <ModalShell title="All pages" onClose={close} done>
          <p className="text-body">Every change counts at once, so the footer has only “Done”.</p>
        </ModalShell>
      ) : null}
      {dialog === 'overlay' ? (
        <FilterDialog showLabel="Show 23 photos" onClose={close}>
          <p className="text-body">Closes with Escape and with a tap beside it.</p>
        </FilterDialog>
      ) : null}
      {notice ? (
        <NoticeBar notice={notice} onUndo={nothing} onClose={() => setNotice(null)} />
      ) : null}
    </div>
  )
}
