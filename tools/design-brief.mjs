import { readFileSync } from 'node:fs'
import { designBrief, listTasks } from '../frontend/src/design-system/taskBrief.ts'

try {
  const key = process.argv[2]
  if (!key || process.argv.length !== 3)
    throw new Error('Usage: node tools/design-brief.mjs --list | <task>')
  const pages = Object.fromEntries(
    ['README.md', 'rules.md', 'development.md'].map((name) => [
      name,
      readFileSync(new URL(`../docs/design-system/${name}`, import.meta.url), 'utf8'),
    ])
  )
  const result = key === '--list' ? listTasks(pages) : designBrief(pages, key)
  console.log(JSON.stringify(result, null, 2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
