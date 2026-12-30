import Field from '../../components/Field'
import type { ActiveFilter } from '../../components/ActiveFilters'
import type { ClientFilter, ClientReview, FeedbackGallery } from '../../shared/api/galleries'
import { count, t } from '../../shared/i18n'

export function photoVersion(version: number | null | undefined, current: number) {
  if (version == null) return null
  return version === current
    ? t('Photo version {version}', { version })
    : t('Photo version {version} · now {current}', { version, current })
}

type Visitors = { visitors: { id: number; name: string; earlier?: boolean }[] }

/** Two people may use the same name, even on the same link. */
export function visitorLabel(gallery: Visitors, id: number): string {
  const who = gallery.visitors.find((v) => v.id === id)
  if (!who) return t('Visitor unavailable')
  const same = gallery.visitors.filter((v) => v.name === who.name && !!v.earlier === !!who.earlier)
  const name = who.name || t('Visitor without a name')
  const distinct =
    same.length > 1 ? t('{name} ({index})', { name, index: same.indexOf(who) + 1 }) : name
  return who.earlier ? t('{name}, with the old link', { name: distinct }) : distinct
}

export const feedbackActive = (f: ClientFilter) =>
  Boolean(
    f.gallery ||
    f.visitor !== undefined ||
    f.stars !== undefined ||
    f.chosen ||
    f.comment ||
    f.marked ||
    f.mine
  )

/** All conditions have to hold for one visit and, where applicable, one comment. */
export function matchesReview(row: ClientReview, f: ClientFilter): boolean {
  if (f.gallery && f.gallery !== row.gallery) return false
  if (f.visitor !== undefined && f.visitor !== row.visitor) return false
  if (f.chosen && !row.chosen) return false
  if (f.stars !== undefined && (!row.stars || (f.stars && row.stars !== f.stars))) return false
  if (!f.comment && !f.marked) return true
  const open = f.marked ? row.open_marked : row.open
  const done = f.marked ? row.done_marked : row.done
  if (f.comment === 'open') return open > 0
  if (f.comment === 'done') return done > 0
  return open + done > 0
}

const comments = {
  any: t('With comments'),
  open: t('Open requests'),
  done: t('Completed requests'),
}
const exact = (stars: number) => count(stars, 'Exactly {n} star', 'Exactly {n} stars')
const starValues = [1, 2, 3, 4, 5]
const toggles = { marked: t('With a marked place'), chosen: t('Selected by the client') }

export function feedbackChips(
  value: ClientFilter,
  onChange: (next: ClientFilter) => void,
  galleries: FeedbackGallery[],
  fixedGallery = false
): ActiveFilter[] {
  const chips: ActiveFilter[] = []
  const add = (label: string, key: keyof ClientFilter) =>
    chips.push({
      label,
      onRemove: () =>
        onChange({
          ...value,
          [key]: undefined,
          ...(key === 'gallery' ? { visitor: undefined } : {}),
        }),
    })
  const gallery = fixedGallery ? galleries[0] : galleries.find((item) => item.id === value.gallery)
  if (value.gallery)
    add(t('Gallery · {name}', { name: gallery?.title ?? t('Gallery unavailable') }), 'gallery')
  if (value.visitor !== undefined)
    add(
      t('Visitor · {name}', {
        name: gallery ? visitorLabel(gallery, value.visitor) : t('Visitor unavailable'),
      }),
      'visitor'
    )
  if (value.mine) add(t('My rating · {value}', { value: exact(value.mine) }), 'mine')
  if (value.stars !== undefined)
    add(
      value.stars
        ? t('Client rating · {value}', { value: exact(value.stars) })
        : t('Rated by a client'),
      'stars'
    )
  if (value.comment) add(comments[value.comment], 'comment')
  if (value.marked) add(toggles.marked, 'marked')
  if (value.chosen) add(toggles.chosen, 'chosen')
  return chips
}

type Props = {
  value: ClientFilter
  onChange: (next: ClientFilter) => void
  galleries: FeedbackGallery[]
  allowMine?: boolean
  fixedGallery?: boolean
  hideLegend?: boolean
}

export function ClientFeedbackFilters({
  value,
  onChange,
  galleries,
  allowMine = true,
  fixedGallery = false,
  hideLegend = false,
}: Props) {
  const gallery = fixedGallery ? galleries[0] : galleries.find((g) => g.id === value.gallery)
  const set = (patch: ClientFilter) => onChange({ ...value, ...patch })
  const numberOf = (text: string) => (text === '' ? undefined : Number(text))
  return (
    <fieldset className="@container min-w-0 space-y-3">
      <legend className={hideLegend ? 'sr-only' : 'field-label'}>{t('Client feedback')}</legend>
      <div className="grid gap-3 @md:grid-cols-2">
        {!fixedGallery && (galleries.length > 0 || value.gallery) ? (
          <Field label={t('Gallery')}>
            {(field) => (
              <select
                {...field}
                value={value.gallery ?? ''}
                onChange={(e) => set({ gallery: e.target.value || undefined, visitor: undefined })}
              >
                <option value="">{t('All galleries')}</option>
                {value.gallery && !gallery ? (
                  <option value={value.gallery} disabled>
                    {t('Gallery unavailable')}
                  </option>
                ) : null}
                {galleries.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : null}
        {gallery && (gallery.visitors.length > 0 || value.visitor !== undefined) ? (
          <Field label={t('Person')}>
            {(field) => (
              <select
                {...field}
                value={value.visitor ?? ''}
                onChange={(e) => set({ visitor: numberOf(e.target.value) })}
              >
                <option value="">{t('All visitors')}</option>
                {value.visitor !== undefined &&
                !gallery.visitors.some((v) => v.id === value.visitor) ? (
                  <option value={value.visitor} disabled>
                    {t('Visitor unavailable')}
                  </option>
                ) : null}
                {gallery.visitors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {visitorLabel(gallery, v.id)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : null}
        {allowMine ? (
          <Field label={t('My rating')} hint={t('Only saved stars in this project.')}>
            {(field) => (
              <select
                {...field}
                value={value.mine ?? ''}
                onChange={(e) => set({ mine: numberOf(e.target.value) })}
              >
                <option value="">{t('All ratings')}</option>
                {starValues.map((n) => (
                  <option key={n} value={n}>
                    {exact(n)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : null}
        <Field label={t('Client rating')}>
          {(field) => (
            <select
              {...field}
              value={value.stars ?? ''}
              onChange={(e) => set({ stars: numberOf(e.target.value) })}
            >
              <option value="">{t('All ratings')}</option>
              <option value="0">{t('Rated by a client')}</option>
              {starValues.map((n) => (
                <option key={n} value={n}>
                  {exact(n)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t('Comments')}>
          {(field) => (
            <select
              {...field}
              value={value.comment ?? ''}
              onChange={(e) =>
                set({ comment: (e.target.value || undefined) as ClientFilter['comment'] })
              }
            >
              <option value="">{t('All photos')}</option>
              {Object.entries(comments).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        {(['marked', 'chosen'] as const).map((key) => (
          <button
            type="button"
            className="chip"
            key={key}
            aria-pressed={Boolean(value[key])}
            onClick={() => set({ [key]: value[key] ? undefined : true })}
          >
            {toggles[key]}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
