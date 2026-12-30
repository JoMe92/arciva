import { useRef, useState } from 'react'
import Disclosure from '../components/Disclosure'
import rules from '../../../docs/design-system/rules.md?raw'
import { exampleRules, findRules, readRules, type DesignRule } from './ruleIndex'

const index = readRules(rules)

/** Look up the rules of the local checkout, including changes under review. */
export default function RuleFinder() {
  const search = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState(() => new URLSearchParams(location.search).get('rule') ?? '')
  const results = findRules(index, query)
  return (
    <search className="space-y-3" aria-label="Design rules">
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={search}
          type="search"
          autoComplete="off"
          enterKeyHint="search"
          className="field field--search min-w-0 max-w-lg"
          aria-label="Find a design rule"
          placeholder="Find a rule…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {query ? (
          <button
            type="button"
            className="btn btn--plain"
            onClick={() => {
              setQuery('')
              search.current?.focus()
            }}
          >
            Clear search
          </button>
        ) : null}
      </div>
      <p role="status" className="text-footnote text-text-muted">
        {!query
          ? 'Try MENU-5, Disclosure or LIST-3 BTN-9.'
          : results.length
            ? `${results.length} of ${index.length} rules`
            : 'No matches. Try a rule number or a shorter word.'}
      </p>
      {results.length ? <RuleList label="Matching rules" entries={results} /> : null}
    </search>
  )
}

export function ExampleRules({ references }: { references: string }) {
  const [shown, setShown] = useState(false)
  const label = `Rules ${references}`
  return (
    <Disclosure
      bare
      title={<span className="text-caption text-text-muted">{label}</span>}
      onToggle={setShown}
    >
      {shown ? <RuleList label={label} entries={exampleRules(index, references)} /> : null}
    </Disclosure>
  )
}

function RuleList({ entries, label }: { entries: DesignRule[]; label: string }) {
  return (
    <ul
      aria-label={label}
      tabIndex={0}
      className="max-h-80 divide-y divide-border overflow-y-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
    >
      {entries.map(({ id, rule, guide, checks }) => (
        <li key={id} className="grid gap-1 py-3 text-body sm:grid-cols-[6rem_1fr]">
          <strong>{id}</strong>
          <div className="min-w-0 wrap-anywhere">
            <p>{rule.replace(/(`|\*\*)/g, '')}</p>
            <p className="mt-1 text-caption text-text-muted">
              {guide} ·{' '}
              {checks.map((check) => (check === 'Eye' ? 'Visual review' : check)).join(', ')}
            </p>
          </div>
        </li>
      ))}
    </ul>
  )
}
