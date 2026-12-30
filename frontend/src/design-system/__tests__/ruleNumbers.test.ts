// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { exampleRules, findRules, readRules } from '../ruleIndex'
import { designBrief, listTasks } from '../taskBrief'

/* A number in a review is only worth something if it leads to exactly one rule. */

const PAGES = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('../../../../docs/design-system/*.md', {
      query: '?raw',
      import: 'default',
      eager: true,
    })
  ).map(([path, text]) => [path.split('/').at(-1) as string, text])
)
const GALLERY = Object.values(
  import.meta.glob<string>('../Gallery.tsx', { query: '?raw', import: 'default', eager: true })
)[0]
const TESTS = [
  // A file does not find itself.
  '/ruleNumbers.test.ts',
  ...Object.keys(import.meta.glob('/src/**/*.test.{ts,tsx}')),
  ...Object.keys(import.meta.glob('../../../../backend/tests/*.py')),
]

const RULES = PAGES['rules.md']
const NUMBER = /^(P|[A-Z]+-)(\d+)$/
const cells = (row: string) =>
  row
    .split('|')
    .slice(1, -1)
    .map((cell) => cell.trim())
const rows = (text: string) =>
  text
    .split('\n')
    .filter((line) => line.startsWith('| '))
    .map(cells)
    .filter(([first]) => NUMBER.test(first))

const [counting, givenUp = ''] = RULES.split('\n## Given up')
const rules = rows(counting)
const numbers = [...rules, ...rows(givenUp)].map(([number]) => number)
const letters = [...new Set(numbers.map((number) => number.replace(/-?\d+$/, '')))]
/** Every place where a text names a rule, also as the end of "SEL-1 to SEL-7". */
const named = (text: string) =>
  [
    ...text.matchAll(
      new RegExp(
        `(?<![\\w-])((?:${letters.filter((one) => one !== 'P').join('|')})-\\d+|P\\d+)\\b`,
        'g'
      )
    ),
  ].map((match) => match[1])

/** The address of a title, as GitHub and the website make it. */
const anchor = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^\w\- ]/g, '')
    .replace(/ /g, '-')
const anchors = Object.fromEntries(
  Object.entries(PAGES).map(([name, text]) => [
    name,
    new Set([...text.matchAll(/^#{1,4} (.+)$/gm)].map((match) => anchor(match[1]))),
  ])
)

describe('numbers of the rules', () => {
  it('makes every active rule and its checks available to the gallery and coding agents', () => {
    const index = readRules(RULES)
    expect(index).toEqual(
      rules.map(([id, rule, link, checks]) => ({
        id,
        rule,
        guide: link.split('](')[1].slice(0, -1),
        checks: checks.replaceAll('`', '').split(', '),
      }))
    )
    expect(findRules(index, 'menu-1, LIST-3').map(({ id }) => id)).toEqual(['MENU-1', 'LIST-3'])
    expect(findRules(index, 'MENU-999')).toEqual([])
    expect(findRules(index, 'menu OverflowMenu.test.tsx').some(({ id }) => id === 'MENU-10')).toBe(
      true
    )
    expect(
      readRules(RULES + '\n## Given up\n| MENU-999 | Retired | [Old](rules.md) | Eye |')
    ).toEqual(index)
  })

  it('shows the active rules beside every example, including both ends of a range', () => {
    const index = readRules(RULES)
    const sections = [...GALLERY.matchAll(/<Part\s+title="[^"]+"\s+rules="([^"]+)"/g)]
    expect(sections).toHaveLength(GALLERY.match(/<Part\b/g)!.length)
    for (const [, references] of sections)
      expect(exampleRules(index, references).length, references).toBeGreaterThan(0)
    expect(exampleRules(index, 'BTN-9, MENU-1 to MENU-3').map(({ id }) => id)).toEqual([
      'BTN-9',
      'MENU-1',
      'MENU-2',
      'MENU-3',
    ])
  })

  it('give every rule one number, in rising order', () => {
    expect(rules.length).toBeGreaterThan(150)
    expect(numbers.filter((number, index) => numbers.indexOf(number) !== index)).toEqual([])
    const falling = rules.filter(([number], index) => {
      const [, group, count] = number.match(NUMBER) ?? []
      const [, before, last] = rules[index - 1]?.[0].match(NUMBER) ?? []
      return group === before && Number(count) <= Number(last)
    })
    expect(falling.map(([number]) => number)).toEqual([])
  })

  it('say for every rule where it is explained and what checks it', () => {
    const unclear = rules.filter(([, rule, more, check]) => {
      const checks = (check ?? '').split(', ')
      return (
        !rule ||
        !/^\[[^\]]+\]\([\w.#-]+\)$/.test(more ?? '') ||
        !checks.every((one) => /^(Eye|Audit|`[\w.]+`)$/.test(one))
      )
    })
    expect(unclear.map(([number]) => number)).toEqual([])
    const tests = rules.flatMap(([, , , check]) =>
      [...check.matchAll(/`([\w.]+)`/g)].map((match) => match[1])
    )
    expect(tests.length).toBeGreaterThan(20)
    expect(
      [...new Set(tests)].filter((name) => !TESTS.some((path) => path.endsWith(`/${name}`)))
    ).toEqual([])
  })

  it('only lead to titles that exist', () => {
    const lost = Object.entries(PAGES).flatMap(([name, text]) =>
      [...text.matchAll(/\]\(([\w-]+\.md)?(?:#([\w-]+))?\)/g)]
        .map(([link, page = name, title]) => ({ link, page, title }))
        .filter(({ page, title }) => !anchors[page] || (title && !anchors[page].has(title)))
        .map(({ link }) => `${name}: ${link}`)
    )
    expect(lost).toEqual([])
  })

  it('are only named where the rule exists', () => {
    const unknown = Object.entries({ ...PAGES, 'Gallery.tsx': GALLERY }).flatMap(([name, text]) =>
      named(text)
        .filter((number) => !numbers.includes(number))
        .map((number) => `${name}: ${number}`)
    )
    expect(unknown).toEqual([])
  })

  it('lead from each task to current rules and their implementation', () => {
    const index = PAGES['README.md'].split('## Start with a task')[1].split('\n## ')[0]
    const tasks = index
      .split('\n')
      .filter((line) => line.startsWith('| '))
      .slice(2)
    const active = new Set(rules.map(([number]) => number))
    expect(tasks.length).toBeGreaterThan(0)
    for (const row of tasks) {
      const [task, start, build, references] = cells(row)
      for (const link of [start, build])
        expect(link, task).toMatch(/^\[[^\]]+\]\([\w-]+\.md(#[\w-]+)?\)$/)
      for (const number of references.split(', ')) expect(active, task).toContain(number)
    }
  })

  it('stand at every finding', () => {
    const findings = PAGES['findings.md'].split('\n').filter((line) => /^\| D\d+ /.test(line))
    expect(findings.length).toBeGreaterThan(20)
    expect(
      findings.filter((row) => !named(cells(row)[3]).length).map((row) => cells(row)[0])
    ).toEqual([])
  })
})

describe('task briefs for developers and coding agents', () => {
  it('prepares each task from the current rules and leaves evidence blank', () => {
    const tasks = listTasks(PAGES)
    expect(tasks.length).toBeGreaterThan(0)
    expect(new Set(tasks.map(({ id }) => id)).size).toBe(tasks.length)
    for (const { id, task } of tasks) {
      const brief = designBrief(PAGES, id)
      expect(brief.task).toBe(task)
      expect(brief.start).toMatch(new RegExp(`^docs/design-system/[^/]+\\.md#${id}$`))
      expect(brief.build).toMatch(/^docs\/design-system\//)
      expect(brief.rules.length).toBeGreaterThan(0)
      for (const rule of brief.rules) {
        const original = rules.find(([number]) => number === rule.id)
        expect(original?.[1]).toBe(rule.rule)
        expect(original?.[2]).toContain(rule.guide.replace('docs/design-system/', ''))
        expect(rule.checks.join(', ')).toBe(original?.[3].replaceAll('`', ''))
      }
      expect(Object.keys(brief.prompts)).toEqual([
        'goal',
        'context',
        'decision',
        'interaction',
        'transitions',
        'data',
        'implementation',
        'acceptance',
        'evidence',
      ])
      expect(Object.keys(brief.record)).toEqual(Object.keys(brief.prompts))
      expect(Object.values(brief.record).every((value) => value === null)).toBe(true)
    }
  })

  it('keeps the documented agent assignment usable with the generated record', () => {
    const guide = PAGES['development.md']
    const example = JSON.parse(guide.split('```json')[1].split('```')[0])
    const brief = designBrief(PAGES, 'ai-and-data')
    expect(Object.keys(example)).toEqual(Object.keys(brief.record))
    expect(example.evidence).toBeNull()
    expect(brief.rules.map(({ id }) => id)).toContain('TRUST-1')
    for (const [, key] of guide.matchAll(/node tools\/design-brief\.mjs ([\w-]+)/g)) {
      if (key !== '--list') expect(designBrief(PAGES, key).id).toBe(key)
    }
  })

  it('produces the same brief from a Windows checkout', () => {
    const windows = Object.fromEntries(
      Object.entries(PAGES).map(([name, text]) => [name, text.replace(/\r?\n/g, '\r\n')])
    )
    expect(designBrief(windows, 'start-from-a-task')).toEqual(
      designBrief(PAGES, 'start-from-a-task')
    )
  })

  it('rejects partial keys and rules that are no longer active', () => {
    expect(() => designBrief(PAGES, 'decide-what')).toThrow('Unknown task')
    const outdated = { ...PAGES, 'rules.md': RULES.replace('| FB-19 |', '| old |') }
    expect(() => designBrief(outdated, 'decide-what-to-show')).toThrow('FB-19')
  })

  it('connects each Apple topic to an Arciva guide and active rules', () => {
    const topics = PAGES['apple-hig.md']
      .split('## Foundations and platforms')[1]
      .split('\n')
      .filter((line) => line.startsWith('| '))
      .map(cells)
      .filter(([first]) => first !== 'Apple topic' && first !== '---')
    expect(topics.length).toBeGreaterThan(0)
    for (const [sources, decision, guide] of topics) {
      expect(sources).toContain('https://developer.apple.com/design/human-interface-guidelines/')
      expect(decision).toMatch(/^\*\*(Keep|Adapt|Extend)/)
      expect(guide).toMatch(/\]\([\w-]+\.md/)
      expect(named(guide).length, sources).toBeGreaterThan(0)
      for (const number of named(guide)) expect(rules.some(([id]) => id === number)).toBe(true)
    }
  })
})
