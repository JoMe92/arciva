import type { Project } from '../../features/projects/types'

/** What a user has typed into the fields of a project. */
export type ProjectDraft = {
  title: string
  desc: string
  client: string
  tags: string[]
  /** Typed, but not added yet. */
  newTag: string
}

const NO_CLIENT = 'Unassigned'

export const createDraft = (project?: Project): ProjectDraft => ({
  title: project?.title ?? '',
  desc: project?.blurb ?? '',
  client: project && project.client !== NO_CLIENT ? project.client : '',
  tags: project?.tags ?? [],
  newTag: '',
})

export function withNewTag({ tags, newTag }: ProjectDraft): string[] {
  const tag = newTag.trim()
  return tag && !tags.includes(tag) ? [...tags, tag] : tags
}

/** The values to save. */
export const finishDraft = (draft: ProjectDraft) => ({
  title: draft.title.trim(),
  desc: draft.desc.trim(),
  client: draft.client.trim() || NO_CLIENT,
  tags: withNewTag(draft),
})
