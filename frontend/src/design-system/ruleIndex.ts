/** The gallery and the command line read the same active rows as reviewers. */
export type DesignRule = {
  id: string
  rule: string
  guide: string
  checks: string[]
}

export function readRules(markdown: string): DesignRule[] {
  const active = markdown.split('\n## Given up')[0]
  return active.split('\n').flatMap((line) => {
    if (!/^\| (P|[A-Z]+-)\d+ \|/.test(line)) return []
    const [id, rule, link, checks] = line
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim())
    const guide = link.match(/^\[[^\]]+\]\(([^)]+)\)$/)?.[1]
    if (!guide || !checks) throw new Error(`Incomplete design rule ${id}`)
    return [{ id, rule, guide, checks: checks.replaceAll('`', '').split(', ') }]
  })
}

/** A list of rule numbers is an exact lookup. Otherwise all words must occur. */
export function findRules(rules: DesignRule[], query: string): DesignRule[] {
  const words = query
    .toLowerCase()
    .split(/[,\s]+/)
    .filter(Boolean)
  if (words.every((word) => /^(p|[a-z]+-)\d+$/.test(word)))
    return rules.filter(({ id }) => words.includes(id.toLowerCase()))
  return rules.filter(({ id, rule, guide, checks }) => {
    const text = [id, rule, guide, ...checks].join(' ').toLowerCase()
    return words.every((word) => text.includes(word))
  })
}

/** The gallery names one or more spans in reading order, e.g. "BTN-9, MENU-1 to MENU-5". */
export function exampleRules(rules: DesignRule[], references: string): DesignRule[] {
  return references.split(', ').flatMap((span) => {
    const [first, last = first] = span.split(' to ')
    const start = rules.findIndex(({ id }) => id === first)
    const end = rules.findIndex(({ id }) => id === last)
    if (start < 0 || end < start) throw new Error(`Unknown design rules: ${span}`)
    return rules.slice(start, end + 1)
  })
}
