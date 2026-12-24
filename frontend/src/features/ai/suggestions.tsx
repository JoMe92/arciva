import { createContext, useContext } from 'react'
import type { AcceptedRatings, AiSuggestion } from '../../shared/api/ai'
import { SparkIcon } from './SparkIcon'

export type Suggestions = Record<string, AiSuggestion>

/** Suggestions for the photos of the open project. */
export const SuggestionsContext = createContext<Suggestions>({})

type Rated = { id: string; rating: number; picked: boolean; rejected: boolean }

/** Once the user has decided, the suggestion does not matter any more. */
export const openSuggestion = (photo: Rated, suggestions: Suggestions): AiSuggestion | null =>
  photo.rating || photo.picked || photo.rejected ? null : (suggestions[photo.id] ?? null)

/** The stars a photo shows: those of the user, otherwise the suggested ones. */
export const shownStars = (photo: Rated, suggestions: Suggestions): number =>
  photo.rating || (openSuggestion(photo, suggestions)?.rating ?? 0)

export const suggestionLabel = ({ rating, pick }: AiSuggestion) =>
  `AI suggests ${rating} star${rating === 1 ? '' : 's'}${pick ? ' and a pick' : ''}`

/** The suggested rating, which must never look like one of the user. */
export function SuggestionBadge({
  suggestion,
  onPhoto = false,
}: {
  suggestion: AiSuggestion | null
  /** On top of a photo instead of the page. */
  onPhoto?: boolean
}) {
  if (!suggestion) return null
  return (
    <span
      role="img"
      aria-label={suggestionLabel(suggestion)}
      title={suggestionLabel(suggestion)}
      className={`inline-flex items-center gap-0.5 rounded-full border border-dashed px-1 leading-[14px] ${
        onPhoto
          ? 'border-white/70 text-white'
          : 'border-[var(--ai,#2C5B58)] text-[var(--ai,#2C5B58)]'
      }`}
    >
      <SparkIcon className="h-2.5 w-2.5" />
      {suggestion.rating}
      {suggestion.pick ? <span aria-hidden="true">· Pick</span> : null}
    </span>
  )
}

export function PhotoSuggestion({ photo, onPhoto }: { photo: Rated; onPhoto?: boolean }) {
  const suggestion = openSuggestion(photo, useContext(SuggestionsContext))
  return <SuggestionBadge suggestion={suggestion} onPhoto={onPhoto} />
}

const photos = (count: number) => `${count} photo${count === 1 ? '' : 's'}`

/** What happened after "Use AI ratings". */
export function acceptedMessage({ photos: changed, kept, without_project }: AcceptedRatings) {
  const parts = [changed ? `AI rating used for ${photos(changed)}.` : 'No rating was changed.']
  if (kept) parts.push(`Your own rating stays for ${photos(kept)}.`)
  if (without_project)
    parts.push(`${photos(without_project)} must be added to a project before a rating.`)
  return parts.join(' ')
}
