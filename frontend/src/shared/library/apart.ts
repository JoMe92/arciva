import type { Library } from './library'

/** Which libraries of other servers the user has decided about, so that the app asks only once. */

export type Decision = 'apart' | 'taken'
const NAME = 'library.'

export async function decisions(lib: Library): Promise<Map<string, Decision>> {
  const rows = await lib.allRows<{ name: string; value: string }>(
    `SELECT name, value FROM facts WHERE scope = ? AND name LIKE '${NAME}%' ORDER BY name`,
    lib.scope
  )
  return new Map(rows.map(({ name, value }) => [name.slice(NAME.length), value as Decision]))
}

export const decide = (lib: Library, scope: string, decision: Decision) =>
  lib.write([
    {
      sql: 'INSERT OR REPLACE INTO facts (scope, name, value) VALUES (?, ?, ?)',
      values: [lib.scope, NAME + scope, decision],
    },
  ])
