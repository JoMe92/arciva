import { afterEach, expect, it } from 'vitest'
import { MOVES, settingsToMove, STAYS } from '../movedSettings'

const files = Object.entries(
  import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/__tests__/**', '!/src/**/*.test.*'], {
    eager: true,
    query: '?raw',
    import: 'default',
  })
).map(([file, text]) => ({ file: file.replace('/src/', ''), text }))
const everything = files.map(({ text }) => text).join('\n')

/** The text of a key as far as the code says it. An ID at the end is not part of it. */
function valueOf(code: string, text: string, depth = 0): string | null {
  const said = code.trim()
  const plain = /^'([^']*)'$/.exec(said)
  if (plain) return plain[1]
  if (/^`[^`]*`$/.test(said)) {
    let known = ''
    for (const [, letters, inner] of said.slice(1, -1).matchAll(/([^$]+)|\$\{([^}]*)\}/g)) {
      const part = letters ?? valueOf(inner, text, depth + 1)
      if (part === null) break
      known += part
    }
    return known || null
  }
  const name = /^(\w+)(\(.*\))?$/.exec(said)?.[1]
  if (!name || depth > 4) return null
  const definition = (start: string) =>
    new RegExp(`${start}const ${name}\\b[^=\\n]*= (?:\\([^)]*\\) => )?('[^']*'|\`[^\`]*\`|\\w+)`)
  // Another file can only mean it if it is exported.
  const found = definition('').exec(text) ?? definition('export ').exec(everything)
  return found && found[1] !== said ? valueOf(found[1], text, depth + 1) : null
}

/** Everything that writes to the storage, with the first argument. */
const written = files.flatMap(({ file, text }) =>
  [
    ...text.matchAll(/localStorage\s*\??\.\s*setItem\(\s*([^,]+),/g),
    ...text.matchAll(/(?<!function )\b(?:useRemembered|usePanelWidth)(?:<[^(]*>)?\(\s*([^,]+),/g),
  ].map(([, code]) => ({ file, code, key: valueOf(code, text) }))
)

it('knows for each key of the storage whether it moves to another server', () => {
  // Both hooks receive their keys from the call sites scanned above.
  const unread = written.filter(({ key }) => key === null)
  expect(unread.map(({ file, code }) => [file, code.trim()]).sort()).toEqual([
    ['features/workspace/panelFit.ts', 'key'],
    ['shared/hooks/useRemembered.ts', 'key'],
  ])
  const keys = [...new Set(written.flatMap(({ key }) => key ?? []))]
  expect(keys.length).toBeGreaterThan(30)
  const unknown = keys.filter(
    (key) => !MOVES.includes(key) && !STAYS.some((start) => key.startsWith(start))
  )
  // Put it into MOVES or STAYS: does it name something of an account?
  expect(unknown).toEqual([])
  // And nothing is in the lists that no code writes any more.
  const unused = [...MOVES, ...STAYS].filter((name) => !keys.some((key) => key.startsWith(name)))
  expect(unused).toEqual([])
})

it('writes to the storage only in ways that the test above can read', () => {
  const others = files.filter(({ text }) =>
    /localStorage\s*\[|Object\.assign\(\s*(window\.)?localStorage|localStorage\.\w+\s*=[^=]/.test(
      text
    )
  )
  expect(others.map(({ file }) => file)).toEqual([])
})

afterEach(() => window.localStorage.clear())

it('takes the settings along, and nothing of an account', () => {
  window.localStorage.setItem('arciva-theme-mode', 'dark')
  window.localStorage.setItem('workspace-layer-effects', 'on')
  window.localStorage.setItem('workspace-hidden-effects', '["orton"]')
  window.localStorage.setItem('stoneTrail:archive', '["p1"]')
  window.localStorage.setItem('arciva:unsaved:u1:page', '[]')
  const moved = settingsToMove()
  expect(moved['arciva-theme-mode']).toBe('dark')
  expect(moved['workspace-layer-effects']).toBe('on')
  expect(moved['workspace-hidden-effects']).toBe('["orton"]')
  // The next page has to forget an older choice.
  expect(moved['arciva-language']).toBeNull()
  expect(Object.keys(moved).filter((key) => !MOVES.includes(key))).toEqual([])
})
