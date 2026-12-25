import React, { useState } from 'react'
import { ChevronRightIcon } from '../../features/workspace/components/icons'
import { withNewTag, type ProjectDraft } from './projectDraft'
import { t } from '../../shared/i18n'

const FIELD =
  'w-full rounded-2xl border bg-[var(--surface,#FFFFFF)] px-4 py-3 text-[14px] outline-none transition-colors focus-visible:ring-1'
const FIELD_COLORS =
  'border-[var(--border,#E1D3B9)] focus-visible:border-[var(--text,#1F1E1B)] focus-visible:ring-[var(--text-muted,#6B645B)]/30'
const LABEL = 'block text-[13px] font-medium text-[var(--text,#1F1E1B)]'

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
  const [open, setOpen] = useState(!brief)
  const { title, desc, client, tags, newTag } = draft
  const allTags = [...existingTags, ...tags.filter((tag) => !existingTags.includes(tag))]

  const addTag = () => onChange({ tags: withNewTag(draft), newTag: '' })
  const toggleTag = (tag: string) =>
    onChange({ tags: tags.includes(tag) ? tags.filter((other) => other !== tag) : [...tags, tag] })

  return (
    <div className="space-y-4">
      <div>
        <label className={LABEL}>
          {t('Project name')}
          <input
            value={title}
            maxLength={200}
            onChange={(event) => onChange({ title: event.target.value })}
            required
            autoFocus
            aria-invalid={Boolean(titleError)}
            className={`${FIELD} mt-1 ${
              titleError
                ? 'border-[var(--danger-border,#F7C9C9)] focus-visible:border-[var(--danger-border,#F7C9C9)] focus-visible:ring-[var(--danger-border,#F7C9C9)]'
                : FIELD_COLORS
            }`}
            placeholder={t('For example, Summer 2026')}
          />
        </label>
        {titleError ? (
          <p role="alert" className="mt-1 text-[12px] text-[var(--danger,#C73A37)]">
            {titleError}
          </p>
        ) : null}
      </div>

      {brief ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex h-11 items-center gap-2 text-[13px] font-semibold"
        >
          <ChevronRightIcon
            className={`h-4 w-4 transition-transform ${open ? 'rotate-90' : ''}`}
            aria-hidden="true"
          />
          {t('Description, client and tags')}
        </button>
      ) : null}

      {open ? (
        <>
          <label className={LABEL}>
            {t('Description')}
            <textarea
              value={desc}
              maxLength={10000}
              onChange={(event) => onChange({ desc: event.target.value })}
              rows={2}
              className={`${FIELD} ${FIELD_COLORS} mt-1 resize-none`}
            />
          </label>
          <label className={LABEL}>
            {t('Client')}
            <input
              value={client}
              maxLength={200}
              onChange={(event) => onChange({ client: event.target.value })}
              className={`${FIELD} ${FIELD_COLORS} mt-1`}
            />
          </label>
          <div role="group" aria-label={t('Tags')}>
            <p className={LABEL} aria-hidden="true">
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
                className={`${FIELD} ${FIELD_COLORS} h-11 min-w-0 flex-1`}
              />
              <button
                type="button"
                onClick={addTag}
                disabled={!newTag.trim()}
                className="h-11 rounded-full border border-[var(--border,#E1D3B9)] px-5 text-[13px] font-semibold hover:border-[var(--text,#1F1E1B)] disabled:opacity-40"
              >
                {t('Add')}
              </button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  )
}
