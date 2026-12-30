import { useRef, useState } from 'react'
import EmptyState from '../components/EmptyState'
import Field from '../components/Field'
import List, { ListRow } from '../components/List'
import LoadFailed from '../components/LoadFailed'
import NoConnection from '../components/NoConnection'
import NoResults from '../components/NoResults'
import HiddenEntries from '../features/things/HiddenEntries'
import LibraryIcon from '../shared/icons/LibraryIcon'

const cases = {
  filtered: ['Filtered', 'The photos are there. Clearing the search changes only this view.'],
  incomplete: [
    'Still loading',
    'More photos may match. See how the message changes when the last photos arrive.',
  ],
  hidden: ['Hidden', 'Showing these entries leaves their saved visibility unchanged.'],
  failed: ['Load failed', 'Try again, then simulate a reply while the retry button is busy.'],
  offline: [
    'Offline',
    'Simulate the connection coming back. The app can then load the photos by itself.',
  ],
  empty: ['First visit', 'An empty library offers a first step. Here it adds two sample photos.'],
}

type Situation = keyof typeof cases

/** A change of situation starts the example over. No server, files or account required. */
export default function RecoveryExample() {
  const select = useRef<HTMLSelectElement>(null)
  const [situation, setSituation] = useState<Situation>('filtered')
  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-3">
      <Field label="Situation" hint={cases[situation][1]}>
        {(field) => (
          <select
            {...field}
            ref={select}
            value={situation}
            onChange={(e) => setSituation(e.target.value as Situation)}
          >
            {Object.entries(cases).map(([key, [title]]) => (
              <option key={key} value={key}>
                {title}
              </option>
            ))}
          </select>
        )}
      </Field>
      <div className="flex min-w-0 flex-col gap-3 lg:col-span-2">
        <Example
          key={situation}
          situation={situation}
          focusSelect={() => select.current?.focus()}
        />
      </div>
    </div>
  )
}

function focusButton(button: HTMLButtonElement | null) {
  button?.focus()
}

function Example({ situation, focusSelect }: { situation: Situation; focusSelect: () => void }) {
  const [step, setStep] = useState<'start' | 'pending' | 'done'>('start')
  const done = step === 'done'
  const finish = () => setStep('done')

  if (situation === 'hidden') {
    return (
      <>
        <HiddenEntries
          shown={done}
          empty={!done}
          onChange={(shown) => setStep(shown ? 'done' : 'start')}
        />
        {done ? (
          <List bare label="People">
            <ListRow title="Robin" detail="2 photos, hidden" />
          </List>
        ) : null}
      </>
    )
  }
  if (done) {
    return (
      <>
        <p role="status" className="text-headline">
          2 photos
        </p>
        <List bare label="Library">
          <ListRow title="Harbour.jpg" />
          <ListRow title="Lighthouse.jpg" />
        </List>
        <button
          type="button"
          className="btn btn--secondary self-start"
          ref={focusButton}
          onClick={() => {
            setStep('start')
            focusSelect()
          }}
        >
          Restart example
        </button>
      </>
    )
  }
  switch (situation) {
    case 'empty':
      return (
        <EmptyState
          icon={<LibraryIcon />}
          title="No photos yet"
          action={{ label: 'Add sample photos', onSelect: finish }}
        >
          All your photos will be here, whether or not they belong to a project.
        </EmptyState>
      )
    case 'offline':
      return (
        <>
          <NoConnection />
          <button type="button" className="btn btn--secondary self-start" onClick={finish}>
            Restore connection
          </button>
        </>
      )
    case 'failed':
      return (
        <>
          <LoadFailed busy={step === 'pending'} onRetry={() => setStep('pending')}>
            Could not load the photos. The server does not answer.
          </LoadFailed>
          {step === 'pending' ? (
            <button
              type="button"
              className="btn btn--secondary self-start"
              ref={focusButton}
              onClick={finish}
            >
              Simulate reply
            </button>
          ) : null}
        </>
      )
    case 'filtered':
    case 'incomplete': {
      const incomplete = situation === 'incomplete' && step === 'start'
      return (
        <>
          <NoResults incomplete={incomplete} onReset={finish} />
          {incomplete ? (
            <button
              type="button"
              className="btn btn--secondary self-start"
              onClick={() => {
                setStep('pending')
                focusSelect()
              }}
            >
              Finish loading
            </button>
          ) : null}
        </>
      )
    }
  }
}
