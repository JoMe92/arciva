import { updateProject, type ProjectApiResponse } from '../../shared/api/projects'

/** Earlier versions kept the archive in the browser under this key. */
export const ARCHIVE_KEY = 'stoneTrail:archive'

let running: Promise<boolean> | null = null

/**
 * Moves the archive of an earlier version to the server. Projects are taken off
 * the stored list once the server accepted them. The others may belong to another
 * account in this browser and stay on it. Resolves to whether projects changed.
 */
export function carryOverArchive(projects: ProjectApiResponse[]): Promise<boolean> {
  running ??= carryOver(projects).finally(() => {
    running = null
  })
  return running
}

async function carryOver(projects: ProjectApiResponse[]): Promise<boolean> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(ARCHIVE_KEY) ?? 'null')
    if (!stored) return false
    const ids = new Set(Array.isArray(stored) ? stored : [])
    const pending = projects.filter((project) => ids.has(project.id) && !project.archived)
    await Promise.all(pending.map((project) => updateProject(project.id, { archived: true })))
    projects.forEach((project) => ids.delete(project.id))
    if (ids.size) localStorage.setItem(ARCHIVE_KEY, JSON.stringify([...ids]))
    else localStorage.removeItem(ARCHIVE_KEY)
    return pending.length > 0
  } catch (err) {
    // The list stays and is tried again on the next visit.
    console.warn('Could not move the archive to the server', err)
    return false
  }
}
