import { ownSteps } from './bringHere'
import type { Library } from './library'
import type { Step } from './rows'
import { moveSteps, ownsNothing, putAwayName, sealSteps } from './takeOver'

/** What happens with the library of the phone after a logout. Without an answer, it is locked. */
export type Goodbye = 'locked' | 'phone' | 'remove'

export type BeforeLogout = {
  photos: number
  /** Changes that the server does not have. */
  unsent: number
  /** Whether the place without an account is free. It has room for one library. */
  canStay: boolean
}

export async function beforeLogout(lib: Library): Promise<BeforeLogout> {
  const row = await lib.one<{ photos: number; unsent: number }>(
    `SELECT (SELECT count(*) FROM photos WHERE scope = ? AND state = 'here') AS photos,
       (SELECT count(*) FROM changes WHERE scope = ? AND kind <> 'link') AS unsent`,
    lib.scope,
    lib.scope
  )
  return {
    photos: row?.photos ?? 0,
    unsent: row?.unsent ?? 0,
    canStay: await ownsNothing(lib),
  }
}

/** From now on, the phone shows it without an account. The same account gets it back by itself. */
export const openSteps = (scope: string, now: number): Step[] => [
  // Only photos of the gallery that nobody has removed, which `ownsNothing` does not count.
  ...moveSteps('', putAwayName(scope, now)),
  { sql: "DELETE FROM facts WHERE scope = ''", values: [] },
  ...moveSteps(scope, ''),
  { sql: 'DELETE FROM facts WHERE scope = ?', values: [scope] },
  {
    // The outbox. It can be about photos that only the server has, and waits for the next login.
    sql: "UPDATE changes SET scope = ? WHERE scope = '' AND kind IN ('marks', 'edits')",
    values: [scope],
  },
  ...ownSteps(),
  ...sealSteps(scope),
]

/** Also what this account has taken over from the phone. The photos stay in the gallery. */
export function removeSteps(scope: string): Step[] {
  const mine = `(scope = ? OR substr(scope, 1, ${putAwayName(scope).length}) = ?)`
  const values = [scope, putAwayName(scope)]
  return [
    ...['places', 'inProjects', 'changes'].map((table) => ({
      sql: `DELETE FROM ${table} WHERE photo IN (SELECT id FROM photos WHERE ${mine})`,
      values,
    })),
    {
      sql: `DELETE FROM inProjects WHERE project IN (SELECT id FROM projects WHERE ${mine})`,
      values,
    },
    ...['changes', 'projects', 'photos', 'facts'].map((table) => ({
      sql: `DELETE FROM ${table} WHERE ${mine}`,
      values,
    })),
  ]
}
