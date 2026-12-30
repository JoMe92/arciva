import { useState } from 'react'
import Disclosure from '../components/Disclosure'
import Field from '../components/Field'
import { OverflowMenu } from '../components/OverflowMenu'
import ModalShell from '../components/modals/ModalShell'

/** Local example. The preset survives closing the menu or the details, never a reload. */
export default function ControlExample() {
  const [name, setName] = useState('Summer')
  const [draft, setDraft] = useState<string | null>(null)
  const [format, setFormat] = useState('JPEG')
  const [location, setLocation] = useState(false)
  const [pinned, setPinned] = useState(false)
  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
      <div
        role="group"
        aria-label="Export preset"
        className="rounded-card border border-border bg-surface px-3 py-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="min-w-0 flex-1 basis-20 wrap-anywhere text-subhead">{name}</h3>
          <button
            type="button"
            className="btn btn--secondary"
            aria-pressed={pinned}
            onClick={() => setPinned(!pinned)}
          >
            Pin
          </button>
          <OverflowMenu
            trigger="plain"
            label={`Actions for ${name}`}
            items={[
              { key: 'rename', label: 'Rename…', onSelect: () => setDraft(name) },
              {
                key: 'location',
                label: 'Include location',
                checked: location,
                onSelect: () => setLocation(!location),
              },
            ]}
          />
        </div>
        <p role="status" className="py-2 text-body text-text-muted">
          {format} · {location ? 'With location' : 'Without location'}
          {pinned ? ' · Pinned' : ''}
        </p>
        <div className="border-t border-border">
          <Disclosure bare title="File settings">
            <Field label="File format">
              {(field) => (
                <select
                  {...field}
                  value={format}
                  onChange={(event) => setFormat(event.target.value)}
                >
                  {['JPEG', 'PNG', 'TIFF', 'HEIF', 'WebP'].map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              )}
            </Field>
          </Disclosure>
        </div>
        {draft !== null ? (
          <ModalShell
            title="Rename preset"
            onClose={() => setDraft(null)}
            primaryLabel="Rename"
            primaryDisabled={!draft.trim()}
            formId="gallery-rename"
          >
            <form
              id="gallery-rename"
              onSubmit={(event) => {
                event.preventDefault()
                if (!draft.trim()) return
                setName(draft.trim())
                setDraft(null)
              }}
            >
              <Field label="Preset name" error={draft.trim() ? undefined : 'Enter a name.'}>
                {(field) => (
                  <input
                    {...field}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                  />
                )}
              </Field>
            </form>
          </ModalShell>
        ) : null}
      </div>
      <dl className="space-y-3 wrap-anywhere text-body">
        <div>
          <dt className="font-semibold">Act directly · BTN-9</dt>
          <dd>Pin changes immediately. Its pressed state also changes the weight of the edge.</dd>
        </div>
        <div>
          <dt className="font-semibold">Offer commands · MENU-5, MENU-12</dt>
          <dd>
            Open the dots with ↓ or ↑. The whole row switches location on or off. Rename… closes the
            menu and asks for a name.
          </dd>
        </div>
        <div>
          <dt className="font-semibold">Reveal a value · LIST-3, FORM-20</dt>
          <dd>
            File settings opens inside the existing frame. The native list shows the chosen format.
            Close the details and check that the value stays.
          </dd>
        </div>
      </dl>
    </div>
  )
}
