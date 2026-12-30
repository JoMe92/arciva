type Pages = Record<string, string>

const rows = (text: string) =>
  text
    .split('\n')
    .filter((line) => line.startsWith('| '))
    .map((line) =>
      line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim())
    )

function table(text: string, heading: string) {
  const section = text.replaceAll('\r\n', '\n').split(`\n## ${heading}\n`)[1]?.split('\n## ')[0]
  const entries = rows(section ?? '').slice(2)
  if (!entries.length) throw new Error(`Missing table for ${heading}`)
  return entries
}

function path(link: string) {
  const target = link.match(/^\[[^\]]+\]\(([\w-]+\.md(?:#[\w-]+)?)\)$/)?.[1]
  if (!target) throw new Error(`Invalid design system link ${link}`)
  return `docs/design-system/${target}`
}

// The first heading identifies the task even if the wording of its label changes.
function tasks(pages: Pages) {
  const seen = new Set<string>()
  return table(pages['README.md'], 'Start with a task').map(([task, first, second, references]) => {
    const start = path(first)
    const id = start.split('#')[1]
    if (!id || seen.has(id)) throw new Error(`Missing or duplicate task key for ${task}`)
    seen.add(id)
    return { id, task, start, build: path(second), references: references.split(', ') }
  })
}

export function listTasks(pages: Pages) {
  return tasks(pages).map(({ id, task }) => ({ id, task }))
}

export function designBrief(pages: Pages, key: string) {
  const entry = tasks(pages).find(({ id }) => id === key)
  if (!entry) throw new Error(`Unknown task "${key}". Use --list to find a task.`)
  const { references, ...task } = entry
  const active = rows(pages['rules.md'].split('\n## Given up')[0])
  const rules = references.map((id) => {
    const matches = active.filter(([number]) => number === id)
    if (matches.length !== 1) throw new Error(`Expected one active rule for ${id}`)
    const [, rule, link, checks] = matches[0]
    return { id, rule, guide: path(link), checks: checks.replaceAll('`', '').split(', ') }
  })
  const fields = table(pages['development.md'], 'Change brief')
  const prompts = Object.fromEntries(fields)
  const record = Object.fromEntries(fields.map(([field]) => [field, null]))
  return { ...task, rules, prompts, record }
}
