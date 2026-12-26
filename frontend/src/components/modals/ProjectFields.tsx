import Disclosure from '../Disclosure'
import Field from '../Field'
import { withNewTag, type ProjectDraft } from './projectDraft'
import { t } from '../../shared/i18n'

export interface ProjectFieldsProps {
  draft: ProjectDraft
  onChange: (patch: Partial<ProjectDraft>) => void
  existingTags: string[]
  titleError?: string | null
  /** Shows only the name until the user asks for more. */
  brief?: boolean
}

/** Fields of a project, for creating and for changing it. */
export default function ProjectFields({
  draft,
  onChange,
  existingTags,
  titleError,
  brief = false,
}: ProjectFieldsProps) {
  const { title, desc, client, tags, newTag } = draft
  const allTags = [...existingTags, ...tags.filter((tag) => !existingTags.includes(tag))]

  const addTag = () => onChange({ tags: withNewTag(draft), newTag: '' })
  const toggleTag = (tag: string) =>
    onChange({ tags: tags.includes(tag) ? tags.filter((other) => other !== tag) : [...tags, tag] })

  const more = (
    <>
      <Field label={t('Description')}>
        {(field) => (
          <textarea
            {...field}
            value={desc}
            maxLength={10000}
            onChange={(event) => onChange({ desc: event.target.value })}
            rows={2}
            className="field resize-none"
          />
        )}
      </Field>
      <Field label={t('Client')}>
        {(field) => (
          <input
            {...field}
            value={client}
            maxLength={200}
            onChange={(event) => onChange({ client: event.target.value })}
          />
        )}
      </Field>
      <div role="group" aria-label={t('Tags')}>
        <p className="field-label" aria-hidden="true">
          {t('Tags')}
        </p>
        {allTags.length ? (
          <div className="mt-1 flex flex-wrap gap-2">
            {allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                aria-pressed={tags.includes(tag)}
                onClick={() => toggleTag(tag)}
                className={`h-9 rounded-full border px-4 text-[13px] font-medium transition-colors pointer-coarse:h-11 ${
                  tags.includes(tag)
                    ? 'border-[var(--primary,#A56A4A)] bg-[var(--primary,#A56A4A)] text-[var(--primary-contrast,#FFFFFF)]'
                    : 'border-[var(--border,#E1D3B9)] text-[var(--text-muted,#6B645B)] hover:border-[var(--text,#1F1E1B)]'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>
        ) : null}
        <div className="mt-2 flex items-center gap-2">
          <input
            value={newTag}
            maxLength={64}
            onChange={(event) => onChange({ newTag: event.target.value })}
            onKeyDown={(event) => {
              // Without a tag, Enter saves the project as in the other fields.
              if (event.key !== 'Enter' || !newTag.trim()) return
              event.preventDefault()
              addTag()
            }}
            aria-label={t('New tag')}
            placeholder={t('New tag')}
            className="field min-w-0 flex-1"
          />
          <button
            type="button"
            onClick={addTag}
            disabled={!newTag.trim()}
            className="btn btn--secondary"
          >
            {t('Add')}
          </button>
        </div>
      </div>
    </>
  )

  return (
    <div className="space-y-4">
      <Field label={t('Project name')} error={titleError}>
        {(field) => (
          <input
            {...field}
            value={title}
            maxLength={200}
            onChange={(event) => onChange({ title: event.target.value })}
            required
            autoFocus
            placeholder={t('For example, Summer 2026')}
          />
        )}
      </Field>
      {brief ? <Disclosure title={t('Description, client and tags')}>{more}</Disclosure> : more}
    </div>
  )
}
