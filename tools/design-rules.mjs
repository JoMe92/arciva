/** Read-only lookup for coding agents. Run with the Node version used to build Arciva. */
import { readFileSync } from 'node:fs'
import { findRules, readRules } from '../frontend/src/design-system/ruleIndex.ts'

const rules = readRules(
  readFileSync(new URL('../docs/design-system/rules.md', import.meta.url), 'utf8')
)
const query = process.argv.slice(2).join(' ')
const matches = query ? findRules(rules, query) : rules
console.log(JSON.stringify(matches, null, 2))
if (!matches.length) process.exitCode = 1
